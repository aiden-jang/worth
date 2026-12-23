import { writeAnalytics } from '../../analytics/worker';
import type { Hono } from 'hono';
import type { AppEnv } from '../context';
import { ApiError, requireItem, requireList, requireLog } from '../data';
import { imageDimensions } from '../../src/shared/image-dimensions';
import { photoFingerprint } from '../photo-gallery';
import { photoContentType, readJson } from '../http';
import { entryDetails } from '../../src/shared/visit-context';
import { experienceInput } from '../../src/shared/memories';
import { fingerprint, operationId } from '../operations';

// The photo belongs to a brand new log. Include it in the same transaction as
// the plan change so a failed attachment never consumes a plan or a retry key.
async function firstPhoto(db: D1Database, owner: string, logId: string, encoded: string, now: number) {
  const bytes = decodeVisitPhoto(encoded);
  const id = crypto.randomUUID();
  return [
    db
      .prepare(
        'INSERT INTO photo_assets(id,owner_id,log_id,content_type,data,fingerprint,created_at) VALUES(?,?,?,?,?,?,?)',
      )
      .bind(id, owner, logId, photoContentType(bytes), bytes.buffer, await photoFingerprint(bytes), now),
    db
      .prepare(
        `INSERT INTO log_photos(log_id,owner_id,content_type,data,updated_at)
      SELECT log_id,owner_id,content_type,data,created_at FROM photo_assets WHERE id=? AND owner_id=?`,
      )
      .bind(id, owner),
    db
      .prepare('UPDATE logs SET cover_photo_id=?,gallery_json=?,gallery_revision=1 WHERE id=? AND owner_id=?')
      .bind(id, JSON.stringify([{ id, caption: '', arrows: [] }]), logId, owner),
  ];
}

export function decodeVisitPhoto(encoded: string) {
  let bytes: Uint8Array;
  try {
    const raw = atob(encoded);
    bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    imageDimensions(bytes, photoContentType(bytes));
  } catch {
    throw new ApiError(415, 'UNSUPPORTED_IMAGE', 'Choose a complete JPEG, PNG or WebP image.');
  }
  return bytes;
}

export function registerExperienceRoutes(api: Hono<AppEnv>) {
  api.get('/items/:id/recent-visits', async (c) => {
    const owner = c.get('ownerId'),
      db = c.env.DB;
    const item = await requireItem(db, owner, c.req.param('id'));
    const { results } = await db
      .prepare(
        `SELECT g.id, g.happened_on AS happenedOn, g.note,
      json_extract(g.context_json,'$.reaction') AS reaction,
      json_extract(g.context_json,'$.order') AS "order",
      json_extract(g.context_json,'$.version') AS version,
      json_extract(g.context_json,'$.location') AS location, COUNT(*) OVER() AS total
      FROM active_logs g WHERE g.owner_id=? AND g.list_id=? AND g.item_id IN
      (SELECT id FROM record_items WHERE owner_id=? AND (id=? OR merged_into_id=?))
      ORDER BY g.happened_on DESC,g.created_at DESC,g.id DESC LIMIT 4`,
      )
      .bind(owner, item.listId, owner, item.id, item.id)
      .all<{
        id: string;
        happenedOn: string;
        note: string;
        reaction: string | null;
        order: string | null;
        version: string | null;
        location: string | null;
        total: number;
      }>();
    return c.json({
      total: results[0]?.total ?? 0,
      visits: results.map(({ id, happenedOn, note, reaction, order, version, location }) => ({
        id,
        happenedOn,
        note,
        reaction,
        detail: note.trim() ? undefined : entryDetails({ order, version, location }) || undefined,
      })),
    });
  });

  api.post('/lists/:listId/experiences', async (c) => {
    const owner = c.get('ownerId'),
      db = c.env.DB;
    const list = await requireList(db, owner, c.req.param('listId'));
    if (list.kind !== 'collection')
      throw new ApiError(400, 'WRONG_LIST_KIND', 'Choose a collection for this experience.');
    const input = await readJson(c.req.raw, experienceInput, 1_200_000 + 32 * 1024);
    const key = operationId(c.req.header('Idempotency-Key'));
    const hash = await fingerprint({ kind: 'experience', listId: list.id, input });
    async function previous() {
      const row = await db
        .prepare('SELECT owner_id, fingerprint, result_json FROM archive_operations WHERE id=?')
        .bind(key)
        .first<{ owner_id: string; fingerprint: string; result_json: string }>();
      if (!row) return null;
      if (row.owner_id !== owner || row.fingerprint !== hash)
        throw new ApiError(
          409,
          'OPERATION_CHANGED',
          'This retry differs from the saved experience. Review your collection before starting another.',
        );
      const result = JSON.parse(row.result_json) as { itemId: string; logId: string };
      return {
        item: await requireItem(db, owner, result.itemId),
        log: await requireLog(db, owner, result.logId),
      };
    }
    const saved = await previous();
    if (saved) return c.json(saved, 201);
    let title = input.title;
    if (input.itemId) {
      const item = await requireItem(db, owner, input.itemId);
      if (item.listId !== list.id)
        throw new ApiError(400, 'INVALID_LOG', 'Choose a record from this collection.');
      if (input.plan) title = item.title;
    }
    const itemId = input.itemId ?? crypto.randomUUID(),
      logId = crypto.randomUUID(),
      now = Math.max(Date.now(), (input.plan?.expectedUpdatedAt ?? 0) + 1);
    try {
      // One D1 transaction records both the new name and its visit, including the retry receipt.
      await db.batch([
        db
          .prepare(
            `SELECT json(CASE WHEN EXISTS(SELECT 1 FROM active_lists WHERE id=? AND owner_id=?) AND (? IS NULL OR EXISTS(SELECT 1 FROM active_items WHERE id=? AND owner_id=? AND list_id=? AND (? IS NULL OR (want_to_try=? AND updated_at=?)))) THEN 'null' ELSE 'experience target changed' END)`,
          )
          .bind(
            list.id,
            owner,
            input.itemId,
            input.itemId,
            owner,
            list.id,
            input.plan?.expectedUpdatedAt ?? null,
            input.plan?.repeat ? 0 : 1,
            input.plan?.expectedUpdatedAt ?? null,
          ),
        db
          .prepare(
            'INSERT INTO archive_operations(id,owner_id,fingerprint,result_json,created_at) VALUES(?,?,?,?,?)',
          )
          .bind(key, owner, hash, JSON.stringify({ itemId, logId }), now),
        ...(!input.itemId
          ? [
              db
                .prepare(
                  'INSERT INTO items(id,list_id,owner_id,title,type,context_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
                )
                .bind(
                  itemId,
                  list.id,
                  owner,
                  input.title,
                  input.type,
                  JSON.stringify(input.itemContext ?? {}),
                  now,
                  now,
                ),
            ]
          : []),
        db
          .prepare(
            'INSERT INTO logs(id,list_id,item_id,owner_id,title,happened_on,note,context_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
          )
          .bind(
            logId,
            list.id,
            itemId,
            owner,
            title,
            input.happenedOn,
            input.note,
            JSON.stringify(input.context),
            now,
            now,
          ),
        ...(input.plan
          ? [
              db
                .prepare(
                  'UPDATE items SET tried=1,want_to_try=0,decision=COALESCE(?,decision),updated_at=? WHERE id=? AND owner_id=?',
                )
                .bind(input.plan.useAsOverall ? input.context.reaction : null, now, itemId, owner),
            ]
          : []),
        ...(input.plan?.photo ? await firstPhoto(db, owner, logId, input.plan.photo, now) : []),
        db.prepare('UPDATE lists SET updated_at=? WHERE id=? AND owner_id=?').bind(now, list.id, owner),
      ]);
    } catch (error) {
      const result = await previous();
      if (result) return c.json(result, 201);
      if (error instanceof Error && error.message.includes('malformed JSON'))
        throw new ApiError(
          409,
          'LOG_CHANGED',
          'The collection changed. Keep your draft and reload before trying again.',
        );
      throw error;
    }
    if (!input.itemId) writeAnalytics(c.env, { name: 'item_created' });
    return c.json(
      { item: await requireItem(db, owner, itemId), log: await requireLog(db, owner, logId) },
      201,
    );
  });
}
