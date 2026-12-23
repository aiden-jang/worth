import type { Hono } from 'hono';
import type { AppEnv } from '../context';
import { ApiError } from '../data';
import { savedSource, visitSource } from '../memory-source';
import type { MonthlyHighlight, YearReview } from '../../src/shared/year-review';

// Match the Memories timeline. A save and a dated experience are separate events.
const saved = `SELECT i.id,i.list_id AS listId,i.title,date(i.created_at/1000,'unixepoch') AS day,
    i.decision='favorite' AS favorite
  FROM active_items i JOIN active_lists l ON i.list_id=l.id AND i.owner_id=l.owner_id
  WHERE i.owner_id=? AND l.archived=0 AND l.kind='collection'
  UNION ALL
  SELECT id,NULL,json_extract(payload_json,'$.title'),date(created_at/1000,'unixepoch'),
    json_extract(payload_json,'$.decision')='favorite'
  FROM inbox_entries WHERE owner_id=? AND trashed_at IS NULL`;
const visits = `SELECT i.id,i.list_id AS listId,i.title,g.id AS logId,g.happened_on AS day
  FROM active_logs g JOIN active_lists l ON g.list_id=l.id AND g.owner_id=l.owner_id
  LEFT JOIN record_items original ON g.item_id=original.id AND g.owner_id=original.owner_id
  LEFT JOIN active_items i ON COALESCE(original.merged_into_id,original.id)=i.id
    AND i.owner_id=g.owner_id AND i.list_id=g.list_id
  WHERE g.owner_id=? AND l.archived=0 AND l.kind='collection'`;

export function registerYearReview(api: Hono<AppEnv>) {
  api.get('/year-review', async (c) => {
    const year = c.req.query('year');
    if (!year || !/^\d{4}$/.test(year)) throw new ApiError(400, 'INVALID_YEAR', 'Choose a four-digit year.');
    const owner = c.get('ownerId'),
      db = c.env.DB;
    const start = year + '-01-01',
      end = year + '-12-31';
    // Only the private review requests excerpts. Limit the response to one event per month.
    const includeHighlights = c.req.query('highlights') === '1';
    const [months, finds, returns, highlights] = await db.batch([
      db
        .prepare(
          `WITH saved AS (${saved}), visits AS (${visits}), events AS (
   SELECT day,1 AS kept,COALESCE(favorite,0) AS fav FROM saved
   UNION ALL SELECT day,0,0 FROM visits
   UNION ALL SELECT json_extract(payload_json,'$.memory.happenedOn'),0,0 FROM inbox_entries
     WHERE owner_id=? AND trashed_at IS NULL
   UNION ALL SELECT happened_on,0,0 FROM active_inbox_visits WHERE owner_id=?
 ) SELECT substr(day,1,7) AS month,sum(kept) AS saved,sum(fav) AS favorites,count(*)-sum(kept) AS visits
   FROM events WHERE day IS NOT NULL GROUP BY month ORDER BY month DESC`,
        )
        .bind(owner, owner, owner, owner, owner),
      db
        .prepare(
          `WITH saved AS (${saved}), finds AS (
     SELECT id,listId,title,day FROM saved WHERE favorite=1 AND day BETWEEN ? AND ?
     ORDER BY day DESC,id DESC LIMIT 3
   ) SELECT id,listId,title,CASE
     WHEN listId IS NULL AND EXISTS(SELECT 1 FROM inbox_photos p WHERE p.inbox_id=f.id
       AND p.owner_id=? AND p.removed_at IS NULL AND p.data IS NOT NULL) THEN '/api/inbox/'||id||'/photo'
     WHEN listId IS NOT NULL AND EXISTS(SELECT 1 FROM item_photos p WHERE p.item_id=f.id
       AND p.owner_id=?) THEN '/api/items/'||id||'/photo' END AS photo
   FROM finds f ORDER BY day DESC,id DESC`,
        )
        .bind(owner, owner, start, end, owner, owner),
      db
        .prepare(
          `WITH visits AS (${visits}), thisYear AS (
     SELECT * FROM visits WHERE id IS NOT NULL AND day BETWEEN ? AND ?
   ), winner AS (
     SELECT id,listId,title,count(*) AS visits FROM thisYear GROUP BY id,listId,title
     HAVING count(*)>=2 ORDER BY visits DESC,max(day) DESC,id DESC LIMIT 1
   ) SELECT w.*,COALESCE(
     (SELECT '/api/items/'||p.item_id||'/photo' FROM item_photos p WHERE p.item_id=w.id AND p.owner_id=?),
     (SELECT '/api/logs/'||v.logId||'/photo' FROM thisYear v JOIN log_photos p ON p.log_id=v.logId
       WHERE v.id=w.id AND p.owner_id=? ORDER BY v.day DESC,v.logId DESC LIMIT 1)
   ) AS photo FROM winner w`,
        )
        .bind(owner, start, end, owner, owner),
      ...(includeHighlights
        ? [
            db
              .prepare(
                `WITH events AS (${savedSource} UNION ALL ${visitSource}), ranked AS (
            SELECT id,itemId,listId,kind,title,date,hasPhoto,
              CASE WHEN length(note)>160 THEN substr(note,1,159)||'…' ELSE coalesce(note,'') END AS note,
              row_number() OVER (PARTITION BY substr(date,1,7)
                ORDER BY hasPhoto + (length(trim(coalesce(note,'')))>0) DESC,
                  date DESC,sortTime DESC,id DESC,kind DESC) AS rank
            FROM events WHERE date BETWEEN ? AND ?
          ) SELECT id,itemId,listId,kind,title,date,hasPhoto,note FROM ranked WHERE rank=1`,
              )
              .bind(owner, '0', owner, owner, '0', owner, owner, start, end),
          ]
        : []),
    ]);
    const allMonths = months.results as YearReview['months'];
    const selected = allMonths.filter((row) => row.month.startsWith(year + '-'));
    for (const row of highlights?.results ?? []) {
      const highlight = row as Omit<MonthlyHighlight, 'hasPhoto'> & { hasPhoto: number };
      const month = selected.find((m) => m.month === highlight.date.slice(0, 7));
      if (month) month.highlight = { ...highlight, hasPhoto: !!highlight.hasPhoto };
    }
    const review: YearReview = {
      year,
      years: [...new Set(allMonths.map((row) => row.month.slice(0, 4)))],
      months: selected,
      saved: selected.reduce((sum, row) => sum + row.saved, 0),
      visits: selected.reduce((sum, row) => sum + row.visits, 0),
      favorites: selected.reduce((sum, row) => sum + row.favorites, 0),
      finds: finds.results as YearReview['finds'],
      mostVisited: (returns.results[0] as YearReview['mostVisited']) ?? null,
    };
    return c.json(review);
  });
}
