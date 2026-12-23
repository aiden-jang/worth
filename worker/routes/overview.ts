import type { Hono } from 'hono';
import type { AppEnv } from '../context';
import { entryDetails } from '../../src/shared/visit-context';
import { listLists } from '../data';
import { datedVisits, savedSource } from '../memory-source';

export function registerOverviewRoutes(api: Hono<AppEnv>): void {
  api.get('/overview', async (c) => {
    const ownerId = c.get('ownerId');
    const lists = await listLists(c.env.DB, ownerId);
    const { results: recent } = await c.env.DB.prepare(
      `WITH recent_records AS (
        SELECT g.id, g.list_id, COALESCE(i.id, g.item_id) AS item_id, l.name AS list_name, l.kind, 'log' AS record_kind,
          COALESCE(i.title, g.title) AS title, COALESCE(i.type, '') AS type, g.happened_on,
          json_extract(g.context_json, '$.order') AS "order",
          json_extract(g.context_json, '$.version') AS version,
          json_extract(g.context_json, '$.location') AS location,
          g.created_at AS recorded_at,substr(g.note,1,180) AS note,g.cover_photo_id IS NOT NULL AS has_photo,
          g.amount, g.unit, g.sets, g.reps, json_extract(g.context_json,'$.reaction') AS decision
        FROM active_logs g
        JOIN active_lists l ON l.id = g.list_id AND l.owner_id = g.owner_id
        LEFT JOIN record_items original ON original.id = g.item_id AND original.owner_id = g.owner_id
        LEFT JOIN active_items i ON i.id = COALESCE(original.merged_into_id, original.id)
          AND i.owner_id = g.owner_id AND i.list_id = g.list_id
        WHERE g.owner_id = ? AND l.kind='collection' AND l.archived = 0
        UNION ALL
        SELECT i.id, i.list_id, i.id AS item_id, l.name AS list_name, l.kind, 'item' AS record_kind,
          i.title, i.type, NULL AS happened_on, NULL AS "order",
          json_extract(i.context_json, '$.version'), json_extract(i.context_json, '$.location'),
          i.updated_at AS recorded_at,substr(i.note,1,180) AS note,i.cover_photo_id IS NOT NULL AS has_photo,
          NULL AS amount, '' AS unit, NULL AS sets, NULL AS reps, i.decision
        FROM active_items i
        JOIN active_lists l ON l.id = i.list_id AND l.owner_id = i.owner_id
        WHERE i.owner_id = ? AND l.kind='collection' AND l.archived = 0
      ), grouped AS (
        SELECT *,
          ROW_NUMBER() OVER (
            PARTITION BY COALESCE(item_id, id)
            ORDER BY recorded_at DESC, record_kind = 'log' DESC, id DESC
          ) AS position,
          SUM(record_kind = 'log') OVER (PARTITION BY COALESCE(item_id, id)) AS visit_count
        FROM recent_records
      )
      SELECT * FROM grouped WHERE position = 1
      ORDER BY recorded_at DESC, id DESC
      LIMIT 12`,
    )
      .bind(ownerId, ownerId)
      .all<{
        id: string;
        list_id: string;
        item_id: string | null;
        list_name: string;
        kind: 'collection' | 'activity';
        record_kind: 'item' | 'log';
        decision: 'favorite' | 'meh' | 'would_not_again' | null;
        title: string;
        type: string;
        order: string | null;
        version: string | null;
        location: string | null;
        happened_on: string | null;
        recorded_at: number;
        visit_count: number;
        note: string;
        has_photo: number;
        amount: number | null;
        unit: string;
        sets: number | null;
        reps: number | null;
      }>();
    const decisionPickQuery = `SELECT l.id AS list_id, l.name AS list_name, i.id AS item_id, i.title, i.type, i.decision
      FROM active_items i
      JOIN active_lists l ON l.id = i.list_id AND l.owner_id = i.owner_id
      WHERE i.owner_id = ? AND l.archived = 0 AND i.decision = ?
      ORDER BY l.updated_at DESC, i.updated_at DESC LIMIT 5`;
    const rankedPickQuery = `SELECT l.id AS list_id, l.name AS list_name, i.id AS item_id, i.title, i.type,
        CAST(r.key AS INTEGER) + 1 AS rank
      FROM active_lists l
      JOIN json_each(l.ranked_ids) r
      JOIN active_items i ON i.id = r.value AND i.owner_id = l.owner_id
      WHERE l.owner_id = ? AND l.kind = 'collection' AND l.archived = 0
      ORDER BY CAST(r.key AS INTEGER) ASC, l.updated_at DESC, i.updated_at DESC
      LIMIT 5`;
    const [rankedQuery, favoritesQuery, notAgainQuery] = await Promise.all([
      c.env.DB.prepare(rankedPickQuery).bind(ownerId).all<{
        list_id: string;
        list_name: string;
        item_id: string;
        title: string;
        type: string;
        rank: number;
      }>(),
      c.env.DB.prepare(decisionPickQuery).bind(ownerId, 'favorite').all<{
        list_id: string;
        list_name: string;
        item_id: string;
        title: string;
        type: string;
        decision: 'favorite';
      }>(),
      c.env.DB.prepare(decisionPickQuery).bind(ownerId, 'would_not_again').all<{
        list_id: string;
        list_name: string;
        item_id: string;
        title: string;
        type: string;
        decision: 'would_not_again';
      }>(),
    ]);
    return c.json({
      lists,
      recent: recent.map((row) => ({
        id: row.id,
        listId: row.list_id,
        listName: row.list_name,
        kind: row.kind,
        recordKind: row.record_kind,
        decision: row.decision,
        itemId: row.item_id,
        title: row.title,
        type: row.type,
        detail: row.note.trim() ? undefined : entryDetails(row).slice(0, 180) || undefined,
        happenedOn: row.happened_on,
        recordedAt: row.recorded_at,
        visitCount: row.visit_count,
        note: row.note,
        hasPhoto: !!row.has_photo,
        amount: row.amount,
        unit: row.unit,
        sets: row.sets,
        reps: row.reps,
      })),
      ranked: rankedQuery.results.map((row) => ({
        listId: row.list_id,
        listName: row.list_name,
        itemId: row.item_id,
        title: row.title,
        type: row.type,
        rank: row.rank,
      })),
      favorites: favoritesQuery.results.map((row) => ({
        listId: row.list_id,
        listName: row.list_name,
        itemId: row.item_id,
        title: row.title,
        type: row.type,
        decision: row.decision,
      })),
      notAgain: notAgainQuery.results.map((row) => ({
        listId: row.list_id,
        listName: row.list_name,
        itemId: row.item_id,
        title: row.title,
        type: row.type,
        decision: row.decision,
      })),
      lastTimes: [],
    });
  });

  api.get('/patterns', async (c) => {
    const ownerId = c.get('ownerId');
    const [summary, mostReturned, lastTouchedCollection, newestCollection, mostKeptCollection] =
      await Promise.all([
        c.env.DB.prepare(
          `WITH saved AS (SELECT reaction AS decision FROM (${savedSource})),
          totals AS (SELECT COUNT(*) AS visits FROM (${datedVisits}))
          SELECT COUNT(*) + (SELECT visits FROM totals) AS total_records,
          (SELECT COUNT(*) FROM active_lists WHERE owner_id=? AND kind='collection') AS total_collections,
          (SELECT COALESCE(SUM(json_array_length(ranked_ids)),0) FROM active_lists
            WHERE owner_id=? AND kind='collection') AS ranked_item_count,
          (SELECT visits FROM totals) AS revisit_count,
          COUNT(*) FILTER (WHERE decision='favorite') AS favorite_count,
          COUNT(*) FILTER (WHERE decision='would_not_again') AS not_again_count,
          COUNT(*) FILTER (WHERE decision='meh') AS meh_count
          FROM saved`,
        )
          // Archive totals include archived collections. Insights stories use active collections only.
          .bind(ownerId, '1', ownerId, ownerId, '1', ownerId, ownerId, ownerId, ownerId)
          .first<{
            total_records: number;
            total_collections: number;
            ranked_item_count: number;
            revisit_count: number;
            favorite_count: number;
            not_again_count: number;
            meh_count: number;
          }>(),
        c.env.DB.prepare(
          `SELECT listId AS list_id,parentId AS item_id,listName AS list_name,title,COUNT(*) AS revisit_count
          FROM (${datedVisits}) WHERE parentId IS NOT NULL GROUP BY listId,parentId
          ORDER BY revisit_count DESC,MAX(date) DESC,title,parentId LIMIT 1`,
        )
          .bind(ownerId, '1', ownerId, ownerId)
          .first<{
            list_id: string | null;
            item_id: string;
            list_name: string;
            title: string;
            revisit_count: number;
          }>(),
        c.env.DB.prepare(
          `SELECT l.id, l.name, COUNT(i.id) AS item_count
        FROM active_lists l
        LEFT JOIN active_items i ON i.list_id = l.id AND i.owner_id = l.owner_id
        WHERE l.owner_id = ? AND l.kind = 'collection'
        GROUP BY l.id
        ORDER BY l.updated_at DESC
        LIMIT 1`,
        )
          .bind(ownerId)
          .first<{ id: string; name: string; item_count: number }>(),
        c.env.DB.prepare(
          `SELECT l.id, l.name, COUNT(i.id) AS item_count
        FROM active_lists l
        LEFT JOIN active_items i ON i.list_id = l.id
        WHERE l.owner_id = ? AND l.kind = 'collection'
        GROUP BY l.id
        ORDER BY l.created_at DESC
        LIMIT 1`,
        )
          .bind(ownerId)
          .first<{ id: string; name: string; item_count: number }>(),
        c.env.DB.prepare(
          `SELECT l.id, l.name, COUNT(i.id) AS item_count
        FROM active_lists l
        JOIN active_items i ON i.list_id = l.id AND i.owner_id = l.owner_id
        WHERE l.owner_id = ? AND l.kind = 'collection'
        GROUP BY l.id
        ORDER BY item_count DESC, l.updated_at DESC, l.name ASC
        LIMIT 1`,
        )
          .bind(ownerId)
          .first<{ id: string; name: string; item_count: number }>(),
      ]);
    return c.json({
      totalRecords: summary?.total_records ?? 0,
      totalCollections: summary?.total_collections ?? 0,
      rankedItemCount: summary?.ranked_item_count ?? 0,
      revisitCount: summary?.revisit_count ?? 0,
      favoriteCount: summary?.favorite_count ?? 0,
      notAgainCount: summary?.not_again_count ?? 0,
      mehCount: summary?.meh_count ?? 0,
      mostReturned: mostReturned
        ? {
            listId: mostReturned.list_id,
            itemId: mostReturned.item_id,
            listName: mostReturned.list_name,
            title: mostReturned.title,
            count: mostReturned.revisit_count,
          }
        : null,
      newestCollection: newestCollection
        ? { id: newestCollection.id, name: newestCollection.name, itemCount: newestCollection.item_count }
        : null,
      lastTouchedCollection: lastTouchedCollection
        ? {
            id: lastTouchedCollection.id,
            name: lastTouchedCollection.name,
            itemCount: lastTouchedCollection.item_count,
          }
        : null,
      mostKeptCollection: mostKeptCollection
        ? {
            id: mostKeptCollection.id,
            name: mostKeptCollection.name,
            itemCount: mostKeptCollection.item_count,
          }
        : null,
    });
  });
}
