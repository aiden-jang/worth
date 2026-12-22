import type { Hono } from 'hono';
import type { AppEnv } from '../context';
import { ApiError } from '../data';
import { searchFilter, searchPageSize } from '../../src/shared/search';
import type { ItemDecision, SearchResult } from '../../src/shared/models';

const likeWord = (value: string) =>
  `COALESCE(${value},'') LIKE json_extract(term.value,'$.pattern') ESCAPE '\\'`;
const contextWords = (value: string) =>
  `EXISTS(SELECT 1 FROM json_tree(${value}) detail WHERE detail.type = 'text' AND detail.atom NOT IN ('', 'none', 'unspecified') AND ${likeWord('detail.atom')})`;
const allWords = (fields: string[], context?: string) =>
  `NOT EXISTS(SELECT 1 FROM json_each(?) term WHERE NOT (${[
    ...fields.map(likeWord),
    ...(context ? [contextWords(context)] : []),
  ].join(' OR ')}))`;
const anyWord = (value: string) => `EXISTS(SELECT 1 FROM json_each(?) term WHERE ${likeWord(value)})`;
const noteClue = (value: string) =>
  `(SELECT substr(${value}, MAX(1, instr(lower(${value}), lower(json_extract(term.value,'$.word'))) - 44), 180)
    FROM json_each(?) term WHERE ${likeWord(value)} LIMIT 1)`;
const contextClue = (value: string) =>
  `(SELECT substr(detail.atom, 1, 180) FROM json_tree(${value}) detail WHERE detail.type = 'text'
    AND detail.atom NOT IN ('', 'none', 'unspecified') AND ${anyWord('detail.atom')} LIMIT 1)`;
const savedClues = (note: string, context: string, type: string) => `
  ${noteClue(note)} AS matched_note,
  ${contextClue(context)} AS matched_context,
  CASE WHEN ${anyWord(type)} THEN ${type} END AS matched_type,
  COALESCE(NULLIF(${type},''), substr(${note}, 1, 180), '') AS fallback_detail`;
const inboxValue = (key: string) => `json_extract(e.payload_json,'$.${key}')`;

interface ResultContext {
  event_day: string;
  place: string | null;
  has_photo: number;
}
function resultContext(row: ResultContext) {
  return {
    date: row.event_day,
    location: row.place || undefined,
    hasPhoto: row.has_photo ? true : undefined,
  };
}
interface SavedClues extends ResultContext {
  matched_note: string | null;
  matched_context: string | null;
  matched_type: string | null;
  fallback_detail: string;
}

function savedResultDetails(row: SavedClues): Pick<SearchResult, 'detail' | 'matches'> {
  const detail = row.matched_note ?? row.matched_context ?? row.fallback_detail;
  const matchedDetail = row.matched_type ?? row.matched_context;
  return {
    detail,
    matches:
      matchedDetail || row.matched_note
        ? { detail: matchedDetail ?? undefined, note: row.matched_note ?? undefined }
        : undefined,
  };
}

export function registerSearchRoutes(api: Hono<AppEnv>): void {
  api.get('/labels', async (c) => {
    const owner = c.get('ownerId');
    const { results } = await c.env.DB.prepare(
      `WITH labels AS (
        SELECT label.value AS name, i.updated_at FROM active_items i
        JOIN active_lists l ON l.id = i.list_id AND l.owner_id = i.owner_id
        JOIN json_each(i.context_json,'$.labels') label
        WHERE i.owner_id = ? AND l.archived = 0 AND label.type = 'text'
        UNION ALL
        SELECT label.value, e.updated_at FROM inbox_entries e
        JOIN json_each(e.payload_json,'$.context.labels') label
        WHERE e.owner_id = ? AND e.trashed_at IS NULL AND label.type = 'text'
      )
      SELECT MIN(name) AS name FROM labels WHERE length(name) BETWEEN 1 AND 32
      GROUP BY lower(name) ORDER BY MAX(updated_at) DESC, lower(name) LIMIT 24`,
    )
      .bind(owner, owner)
      .all<{ name: string }>();
    return c.json({ labels: results.map(({ name }) => name) });
  });
  api.get('/search', async (c) => {
    const term = (c.req.query('q') ?? '').trim();
    const parsed = searchFilter.safeParse(c.req.query());
    if (!parsed.success) throw new ApiError(400, 'INVALID_FILTER', 'Choose a valid search filter and page');
    const { scope, list, call, status, offset, from, to, location, basis } = parsed.data;
    if (from && to && from > to)
      throw new ApiError(400, 'INVALID_FILTER', 'Choose an end date on or after the start date.');
    const narrowed = !!(from || to || location || basis);
    const bounds = [from ?? '', to ?? '9999-12-31', location ?? ''];
    const within = (day: string, place: string) =>
      `${day} BETWEEN ? AND ? AND instr(lower(COALESCE(${place},'')),lower(?))>0`;
    const itemDay = "date(i.created_at/1000,'unixepoch')";
    const itemPlace = "json_extract(original.context_json,'$.location')";
    const visitPlace =
      "COALESCE(NULLIF(json_extract(g.context_json,'$.location'),''),json_extract(original.context_json,'$.location'))";

    const tokens = term.split(/\s+/u).filter(Boolean);
    if (term.length > 120 || tokens.length > 12 || (term && term.length < 2))
      throw new ApiError(400, 'INVALID_QUERY', 'Search with 2 to 120 characters and up to 12 words');
    if (!term && !narrowed && !list && !call && status === 'all')
      throw new ApiError(400, 'INVALID_QUERY', 'Enter a search or choose a filter');
    const words = JSON.stringify(
      [...new Set(tokens)].map((word) => ({ word, pattern: `%${word.replace(/[\\%_]/g, '\\$&')}%` })),
    );
    const owner = c.get('ownerId');
    const limit = searchPageSize + 1;
    const decision = call === 'none' ? null : call;
    const collectionOnly = list === 'inbox' ? '' : list;

    const { results: lists } =
      term &&
      !narrowed &&
      !call &&
      status === 'all' &&
      list !== 'inbox' &&
      (scope === 'all' || scope === 'lists')
        ? await c.env.DB.prepare(
            `SELECT id, name, kind, description, archived FROM active_lists
            WHERE kind='collection' AND owner_id = ? AND (? = '' OR id = ?) AND ${allWords(['name', 'description'])}
            ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`,
          )
            .bind(owner, collectionOnly, collectionOnly, words, limit, offset)
            .all<{ id: string; name: string; kind: string; description: string; archived: number }>()
        : { results: [] };

    const { results: items } =
      basis !== 'visit' && list !== 'inbox' && (scope === 'all' || scope === 'items')
        ? await c.env.DB.prepare(
            `SELECT i.id, i.list_id, l.name AS list_name, l.archived, i.title, i.decision, i.want_to_try, ${itemDay} AS event_day,${itemPlace} AS place,i.cover_photo_id IS NOT NULL AS has_photo,
              ${savedClues('original.note', 'original.context_json', 'original.type')}
            FROM record_items original
            JOIN active_items i ON i.id = COALESCE(original.merged_into_id, original.id)
            JOIN active_lists l ON l.id = i.list_id AND l.owner_id = i.owner_id
            WHERE i.owner_id = ? AND ${within(itemDay, itemPlace)} AND (? = '' OR i.list_id = ?) AND (? = '' OR i.decision IS ?)
              AND (? <> 'want' OR (i.want_to_try = 1 AND l.archived = 0))
              AND (? <> 'tried' OR i.tried = 1 OR i.decision IS NOT NULL OR EXISTS(
                SELECT 1 FROM active_logs g WHERE g.owner_id = i.owner_id AND g.item_id IN (
                  SELECT source.id FROM record_items source
                  WHERE source.owner_id = i.owner_id AND (source.id = i.id OR source.merged_into_id = i.id))))
              AND ${allWords(['i.title', 'original.title', 'original.type', 'original.note'], 'original.context_json')}
            GROUP BY i.id ORDER BY i.updated_at DESC, i.id DESC LIMIT ? OFFSET ?`,
          )
            .bind(
              words,
              words,
              words,
              owner,
              ...bounds,
              collectionOnly,
              collectionOnly,
              call,
              decision,
              status,
              status,
              words,
              limit,
              offset,
            )
            .all<
              SavedClues & {
                id: string;
                list_id: string;
                list_name: string;
                archived: number;
                title: string;
                decision: ItemDecision | null;
                want_to_try: number;
              }
            >()
        : { results: [] };

    const exercise =
      '(g.exercise_mode = 1 OR json_array_length(g.exercise_sets) > 0 OR g.sets IS NOT NULL OR g.reps IS NOT NULL)';
    const reaction = "json_extract(g.context_json,'$.reaction')";
    const { results: logs } =
      basis !== 'overall' && status !== 'want' && list !== 'inbox' && (scope === 'all' || scope === 'logs')
        ? await c.env.DB.prepare(
            `SELECT g.id, g.list_id, COALESCE(i.id, g.item_id) AS item_id, l.name AS list_name, l.archived,
              COALESCE(i.title, g.title) AS title, ${reaction} AS reaction, g.happened_on AS event_day,${visitPlace} AS place,g.cover_photo_id IS NOT NULL AS has_photo,
              COALESCE(g.happened_on || ' · ' || COALESCE(${noteClue('g.note')}, ${contextClue('g.context_json')}), g.happened_on) AS detail,
              ${exercise} AS exercise
            FROM active_logs g
            JOIN active_lists l ON l.id = g.list_id AND l.owner_id = g.owner_id
            LEFT JOIN record_items original ON original.id = g.item_id AND original.owner_id = g.owner_id
            LEFT JOIN active_items i ON i.id = COALESCE(original.merged_into_id, original.id) AND i.owner_id = g.owner_id
            WHERE g.owner_id = ? AND ${within('g.happened_on', visitPlace)} AND l.kind='collection' AND (? = '' OR g.list_id = ?)
              AND (? <> 'tried' OR l.kind = 'collection')
              AND (? = '' OR (g.item_id IS NOT NULL AND ${reaction} IS ?))
              AND ${allWords(['i.title', 'g.title', 'g.note'], 'g.context_json')}
            ORDER BY g.happened_on DESC, g.created_at DESC, g.id DESC LIMIT ? OFFSET ?`,
          )
            .bind(
              words,
              words,
              owner,
              ...bounds,
              collectionOnly,
              collectionOnly,
              status,
              call,
              decision,
              words,
              limit,
              offset,
            )
            .all<{
              exercise: number;
              event_day: string;
              place: string | null;
              has_photo: number;
              id: string;
              list_id: string;
              item_id: string | null;
              list_name: string;
              archived: number;
              title: string;
              detail: string;
              reaction: ItemDecision | null;
            }>()
        : { results: [] };

    const overall = inboxValue('decision');
    const visitsOnly = basis === 'visit' || scope === 'logs';
    const { results: inbox } =
      !collectionOnly &&
      (scope === 'all' || scope === 'inbox' || scope === 'logs') &&
      !(visitsOnly && basis === 'overall')
        ? await c.env.DB.prepare(
            `WITH candidates AS (
            SELECT id,payload_json,updated_at,
              json_extract(payload_json,'$.memory.reaction') AS visit_reaction,
              COALESCE(json_extract(payload_json,'$.memory.happenedOn'),date(created_at/1000,'unixepoch')) AS event_day,
              json_extract(payload_json,'$.context.location') AS place,
              EXISTS(SELECT 1 FROM inbox_photos p WHERE p.inbox_id=inbox_entries.id AND p.owner_id=inbox_entries.owner_id AND p.removed_at IS NULL AND p.data IS NOT NULL) AS has_photo,
              NULL AS visit_id
            FROM inbox_entries WHERE owner_id=? AND trashed_at IS NULL
              AND (?=0 OR json_extract(payload_json,'$.memory.happenedOn') IS NOT NULL)
            UNION ALL
            SELECT inbox_id,json_set(payload_json,'$.note',note,'$.context',json(context_json)),created_at,
              json_extract(context_json,'$.reaction'),happened_on,
              COALESCE(NULLIF(json_extract(context_json,'$.location'),''),json_extract(payload_json,'$.context.location')),
              data IS NOT NULL,id FROM active_inbox_visits WHERE owner_id=? AND ?=0
          )
            SELECT e.id,e.visit_id,e.event_day,e.place,e.has_photo,
              e.updated_at, ${inboxValue('title')} AS title, ${overall} AS decision, e.visit_reaction AS reaction,
              ${inboxValue('wantToTry')} AS want_to_try,
              ${savedClues(inboxValue('note'), inboxValue('context'), inboxValue('type'))}
            FROM candidates e WHERE ${within('e.event_day', 'e.place')}
              AND (?='' OR CASE
                WHEN e.visit_id IS NOT NULL OR ?=1 THEN e.visit_reaction IS ?
                WHEN ?=1 OR ${inboxValue('memory.happenedOn')} IS NULL THEN ${overall} IS ?
                WHEN ?='none' THEN COALESCE(${overall},e.visit_reaction) IS NULL
                ELSE ${overall} = ? OR e.visit_reaction = ? END)
              AND (? <> 'want' OR ${inboxValue('wantToTry')} = 1)
              AND (? <> 'tried' OR ${inboxValue('tried')} = 1 OR ${overall} IS NOT NULL
                OR ${inboxValue('memory.happenedOn')} IS NOT NULL OR e.visit_id IS NOT NULL)
              AND ${allWords(['title', 'type', 'note'].map(inboxValue), inboxValue('context'))}
            ORDER BY e.event_day DESC,e.updated_at DESC,e.id DESC,e.visit_id DESC LIMIT ? OFFSET ?`,
          )
            .bind(
              owner,
              Number(visitsOnly),
              owner,
              Number(basis === 'overall'),
              words,
              words,
              words,
              ...bounds,
              call,
              Number(visitsOnly),
              decision,
              Number(basis === 'overall'),
              decision,
              call,
              decision,
              decision,
              status,
              status,
              words,
              limit,
              offset,
            )
            .all<
              SavedClues & {
                id: string;
                visit_id: string | null;
                title: string;
                decision: ItemDecision | null;
                reaction: ItemDecision | null;
                want_to_try: number;
              }
            >()
        : { results: [] };

    return c.json({
      nextOffset: [lists, items, logs, inbox].some((rows) => rows.length > searchPageSize)
        ? offset + searchPageSize
        : null,
      results: [
        ...inbox.slice(0, searchPageSize).map((row) => {
          const { id, title, decision, reaction, want_to_try } = row;
          const showReaction =
            !!row.visit_id ||
            visitsOnly ||
            (basis !== 'overall' && reaction && (!decision || (call === reaction && decision !== call)));
          return {
            id,
            title,
            ...resultContext(row),
            ...savedResultDetails(row),
            listId: '',
            listName: 'Inbox',
            kind: 'inbox' as const,
            visitId: row.visit_id ?? undefined,
            itemId: null,
            decision: (showReaction ? reaction : decision) ?? undefined,
            visitReaction: showReaction ? true : undefined,
            wantToTry: want_to_try ? true : undefined,
          };
        }),
        ...lists.slice(0, searchPageSize).map((row) => ({
          id: row.id,
          listId: row.id,
          listName: row.name,
          listArchived: Boolean(row.archived),
          title: row.name,
          detail: row.description || row.kind,
          kind: 'list' as const,
          itemId: null,
        })),
        ...items.slice(0, searchPageSize).map((row) => ({
          id: row.id,
          listId: row.list_id,
          listName: row.list_name,
          listArchived: Boolean(row.archived),
          title: row.title,
          ...resultContext(row),
          ...savedResultDetails(row),
          kind: 'item' as const,
          itemId: null,
          decision: row.decision ?? undefined,
          wantToTry: row.want_to_try ? true : undefined,
        })),
        ...logs.slice(0, searchPageSize).map((row) => ({
          id: row.id,
          listId: row.list_id,
          listName: row.list_name,
          listArchived: Boolean(row.archived),
          title: row.title,
          ...resultContext(row),
          detail: row.detail,
          kind: 'log' as const,
          exercise: Boolean(row.exercise),
          itemId: row.item_id,
          decision: row.reaction ?? undefined,
          visitReaction: true,
        })),
      ],
    });
  });
}
