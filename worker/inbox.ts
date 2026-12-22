import { inboxEntry, type InboxEntry, type InboxVisit } from '../src/shared/inbox';
import { ApiError } from './data';

export type InboxRow = {
  id: string;
  payload_json: string;
  revision: number;
  created_at: number;
  updated_at: number;
  photo_id?: string | null;
  photo_type?: string;
  photo_fingerprint?: string | null;
  photo_created_at?: number;
  photo_available?: number;
};
export const inboxQuery = `SELECT e.*,p.id AS photo_id,p.content_type AS photo_type,
  p.fingerprint AS photo_fingerprint,p.created_at AS photo_created_at,p.data IS NOT NULL AS photo_available
  FROM inbox_entries e LEFT JOIN inbox_photos p ON p.inbox_id=e.id AND p.owner_id=e.owner_id AND p.removed_at IS NULL`;
export function mapInbox(row: InboxRow): InboxEntry {
  return inboxEntry.parse({
    ...JSON.parse(row.payload_json),
    id: row.id,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    photo: row.photo_id
      ? {
          id: row.photo_id,
          contentType: row.photo_type,
          fingerprint: row.photo_fingerprint ?? null,
          createdAt: row.photo_created_at,
          available: !!row.photo_available,
        }
      : null,
  });
}
export const visitQuery = `SELECT id, inbox_id, happened_on, note, context_json, created_at, photo_id,
 content_type, fingerprint, data IS NOT NULL AS available FROM active_inbox_visits WHERE owner_id=?`;
export function attachVisits(entries: InboxEntry[], rows: unknown[]) {
  const parents = new Map(entries.map((entry) => [entry.id, entry]));
  for (const value of rows) {
    const row = value as {
      id: string;
      inbox_id: string;
      happened_on: string;
      note: string;
      context_json: string;
      created_at: number;
      photo_id: string | null;
      content_type: NonNullable<InboxVisit['photo']>['contentType'];
      fingerprint: string | null;
      available: number;
    };
    const parent = parents.get(row.inbox_id);
    if (parent)
      (parent.visits ??= []).push({
        id: row.id,
        happenedOn: row.happened_on,
        note: row.note,
        context: JSON.parse(row.context_json),
        createdAt: row.created_at,
        photo: row.photo_id
          ? {
              id: row.photo_id,
              contentType: row.content_type,
              fingerprint: row.fingerprint,
              createdAt: row.created_at,
              available: !!row.available,
            }
          : null,
      });
  }
  return entries;
}
export const visitOrder = ' ORDER BY happened_on DESC,created_at DESC,id DESC';
export async function readInbox(db: D1Database, owner: string): Promise<InboxEntry[]> {
  const [rows, visits] = await db.batch([
    db
      .prepare(
        `${inboxQuery} WHERE e.owner_id = ? AND e.trashed_at IS NULL ORDER BY e.created_at DESC, e.id DESC`,
      )
      .bind(owner),
    db.prepare(visitQuery + visitOrder).bind(owner),
  ]);
  return attachVisits((rows.results as InboxRow[]).map(mapInbox), visits.results);
}
export async function requireInbox(db: D1Database, owner: string, id: string) {
  const [inbox, visits] = await db.batch([
    db.prepare(`${inboxQuery} WHERE e.id = ? AND e.owner_id = ? AND e.trashed_at IS NULL`).bind(id, owner),
    db.prepare(visitQuery + ' AND inbox_id=?' + visitOrder).bind(owner, id),
  ]);
  const row = inbox.results[0] as InboxRow | undefined;
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'This Inbox find is unavailable.');
  return attachVisits([mapInbox(row)], visits.results)[0];
}
export type InboxResult = {
  entryId: string;
  itemId: string | null;
  listId: string | null;
  logId?: string | null;
  sourceId?: string;
};
export async function previousInboxOperation(
  db: D1Database,
  owner: string,
  id: string,
  kind: 'create' | 'file',
  hash: string,
): Promise<InboxResult | null> {
  const row = await db
    .prepare('SELECT * FROM inbox_operations WHERE id = ?')
    .bind(id)
    .first<{ owner_id: string; kind: string; fingerprint: string; result_json: string }>();
  if (!row) return null;
  if (row.owner_id !== owner || row.kind !== kind || row.fingerprint !== hash)
    throw new ApiError(
      409,
      'INBOX_REQUEST_CHANGED',
      'This retry differs from the saved request. Check the Inbox before starting again.',
    );
  return JSON.parse(row.result_json);
}
export function inboxGuard(db: D1Database, sql: string, bindings: (string | number)[]) {
  return db.prepare(`SELECT json(CASE WHEN (${sql}) THEN 'null' ELSE 'inbox changed' END)`).bind(...bindings);
}
export function inboxChanged(error: unknown): never {
  if (error instanceof Error && error.message.includes('malformed JSON'))
    throw new ApiError(
      409,
      'INBOX_CHANGED',
      'The Inbox or destination changed, or the Inbox is full. Refresh before trying again.',
    );
  throw error;
}
