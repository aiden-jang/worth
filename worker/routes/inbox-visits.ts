import type { Hono } from 'hono';
import type { AppEnv } from '../context';
import { inboxVisitInput, inboxVisitChange } from '../../src/shared/inbox';
import { readJson, photoContentType } from '../http';
import { ApiError } from '../data';
import { photoFingerprint } from '../photo-gallery';
import { decodeVisitPhoto } from './experiences';
import { fingerprint, operationId } from '../operations';
import { inboxGuard, inboxChanged, requireInbox } from '../inbox';

export function registerInboxVisits(api: Hono<AppEnv>) {
  api.get('/inbox-visits/:id/photo', async (c) => {
    const photo = await c.env.DB.prepare(
      'SELECT data,content_type FROM active_inbox_visits WHERE id=? AND owner_id=? AND data IS NOT NULL',
    )
      .bind(c.req.param('id'), c.get('ownerId'))
      .first<{ data: number[]; content_type: string }>();
    if (!photo) throw new ApiError(404, 'NOT_FOUND', 'This photo is unavailable.');
    return new Response(new Uint8Array(photo.data), {
      headers: { 'Content-Type': photo.content_type, 'Cache-Control': 'private, no-store' },
    });
  });
  api.put('/inbox/:id/visits/:visitId', async (c) => {
    const db = c.env.DB,
      owner = c.get('ownerId'),
      { id, visitId } = c.req.param();
    const input = await readJson(c.req.raw, inboxVisitChange, 1_200_000 + 32 * 1024);
    const now = Date.now();
    const changes = [
      inboxGuard(
        db,
        'SELECT EXISTS(SELECT 1 FROM active_inbox_visits v JOIN inbox_entries e ON e.id=v.inbox_id WHERE v.id=? AND v.inbox_id=? AND v.owner_id=? AND e.revision=?)',
        [visitId, id, owner, input.expectedRevision],
      ),
    ];
    if ('trash' in input) {
      changes.push(
        db
          .prepare('UPDATE inbox_visits SET trashed_at=? WHERE id=? AND owner_id=?')
          .bind(now, visitId, owner),
      );
    } else {
      changes.push(
        db
          .prepare(
            `UPDATE inbox_visits SET happened_on=?,note=?,context_json=json_set(context_json,'$.reaction',?) WHERE id=? AND owner_id=?`,
          )
          .bind(input.happenedOn, input.note, input.reaction, visitId, owner),
      );
      if (input.photo !== undefined) {
        const bytes = input.photo ? decodeVisitPhoto(input.photo) : null;
        changes.push(
          db
            .prepare(
              'UPDATE inbox_visits SET photo_id=?,content_type=?,fingerprint=?,data=? WHERE id=? AND owner_id=?',
            )
            .bind(
              bytes ? crypto.randomUUID() : null,
              bytes ? photoContentType(bytes) : null,
              bytes ? await photoFingerprint(bytes) : null,
              bytes?.buffer ?? null,
              visitId,
              owner,
            ),
        );
      }
    }
    changes.push(
      db
        .prepare(
          'UPDATE inbox_entries SET revision=revision+1,updated_at=max(updated_at+1,?) WHERE id=? AND owner_id=?',
        )
        .bind(now, id, owner),
    );
    await db.batch(changes).catch(inboxChanged);
    return c.json({ entry: await requireInbox(db, owner, id) });
  });
  api.post('/inbox/:id/visits', async (c) => {
    const db = c.env.DB,
      owner = c.get('ownerId'),
      id = c.req.param('id'),
      key = operationId(c.req.header('Idempotency-Key'));
    const input = await readJson(c.req.raw, inboxVisitInput, 1_200_000 + 32 * 1024);
    const hash = await fingerprint({ kind: 'unfiledVisit', id, input });
    const reply = async () => c.json({ entry: await requireInbox(db, owner, id) }, 201);
    async function replay() {
      const prior = await db
        .prepare('SELECT owner_id,fingerprint FROM archive_operations WHERE id=?')
        .bind(key)
        .first<{ owner_id: string; fingerprint: string }>();
      if (!prior) return false;
      if (prior.owner_id !== owner || prior.fingerprint !== hash)
        throw new ApiError(409, 'OPERATION_CHANGED', 'This retry differs from the saved experience.');
      return true;
    }
    if (await replay()) return reply();
    const bytes = input.photo ? decodeVisitPhoto(input.photo) : null;
    const visitId = crypto.randomUUID(),
      now = Date.now();
    try {
      await db.batch([
        inboxGuard(
          db,
          'SELECT EXISTS(SELECT 1 FROM inbox_entries WHERE id=? AND owner_id=? AND revision=? AND trashed_at IS NULL)',
          [id, owner, input.expectedRevision],
        ),
        db
          .prepare(
            'INSERT INTO archive_operations(id,owner_id,fingerprint,result_json,created_at) VALUES(?,?,?,?,?)',
          )
          .bind(key, owner, hash, JSON.stringify({ visitId }), now),
        db
          .prepare(
            `INSERT INTO inbox_visits(id,inbox_id,owner_id,happened_on,note,context_json,created_at,photo_id,content_type,fingerprint,data)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .bind(
            visitId,
            id,
            owner,
            input.happenedOn,
            input.note,
            JSON.stringify(input.context),
            now,
            bytes ? crypto.randomUUID() : null,
            bytes ? photoContentType(bytes) : null,
            bytes ? await photoFingerprint(bytes) : null,
            bytes?.buffer ?? null,
          ),
        db
          .prepare(
            `UPDATE inbox_entries SET payload_json=json_set(payload_json,'$.tried',json('true'),'$.wantToTry',json('false'),
       '$.decision',COALESCE(?,json_extract(payload_json,'$.decision'))),revision=revision+1,updated_at=max(updated_at+1,?) WHERE id=? AND owner_id=?`,
          )
          .bind(input.useAsOverall ? input.context.reaction : null, now, id, owner),
      ]);
    } catch (error) {
      if (await replay()) return reply();
      inboxChanged(error);
    }
    return reply();
  });
}

// Copy visits and attachments before cascading deletion of their Unfiled parent.
export function fileInboxVisits(
  db: D1Database,
  owner: string,
  entryId: string,
  listId: string,
  itemId: string,
  title: string,
  now: number,
) {
  return [
    db
      .prepare(
        `INSERT INTO logs(id,list_id,item_id,owner_id,title,happened_on,note,context_json,created_at,updated_at,cover_photo_id,gallery_json,gallery_revision,trashed_at)
 SELECT id,?,?,owner_id,?,happened_on,note,context_json,created_at,?,photo_id,
 CASE WHEN photo_id IS NULL THEN '[]' ELSE json_array(json_object('id',photo_id,'caption','','arrows',json('[]'))) END, photo_id IS NOT NULL,trashed_at
 FROM inbox_visits WHERE owner_id=? AND inbox_id=?`,
      )
      .bind(listId, itemId, title, now, owner, entryId),
    db
      .prepare(
        `INSERT INTO photo_assets(id,owner_id,log_id,content_type,data,fingerprint,created_at)
 SELECT photo_id,owner_id,id,content_type,data,fingerprint,created_at FROM inbox_visits WHERE owner_id=? AND inbox_id=? AND photo_id IS NOT NULL`,
      )
      .bind(owner, entryId),
    db
      .prepare(
        `INSERT INTO log_photos(log_id,owner_id,content_type,data,updated_at)
 SELECT id,owner_id,content_type,data,? FROM inbox_visits WHERE owner_id=? AND inbox_id=? AND data IS NOT NULL`,
      )
      .bind(now, owner, entryId),
  ];
}
