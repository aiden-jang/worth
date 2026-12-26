// @vitest-environment node
import { receiptInput, emptyReceipt, receiptLineSuggestions, receiptDigest } from '../src/shared/receipts';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';
import app from '../worker/index';
import type { Item, ListDetail, ListSummary, Log } from '../src/shared/models';
import { archiveFile, type ArchiveFile } from '../src/shared/portability';
import { largeArchive } from './fixtures/large-archive';
import { itemInput } from '../src/shared/validation';
import type { InboxEntry } from '../src/shared/inbox';
import { itemContext } from '../src/shared/item-context';
import { emptyCollectionShelf } from '../src/shared/workspace';
import { addGalleryPhoto } from '../worker/photo-gallery';
import type { Preferences, MemoryPage } from '../src/shared/memories';

vi.mock('@aidenjang/auth-client', () => ({
  resolveSession: async (request: Request) => {
    const userId = request.headers.get('cookie')?.match(/preview_user=([a-z]+)/)?.[1];
    return userId
      ? {
          state: 'signed-in',
          user: {
            id: userId,
            email: `${userId}@example.test`,
            displayName: userId,
            emailVerified: !request.headers.has('x-test-unverified'),
          },
        }
      : { state: 'signed-out' };
  },
}));

// Real D1 operations need more headroom than the default 5s component-test budget.
vi.setConfig({ testTimeout: 30_000 });

let platform: PlatformProxy<Env>;

beforeAll(async () => {
  platform = await getPlatformProxy<Env>({ persist: false, remoteBindings: false });
  for (const file of [
    '0001_initial.sql',
    '0002_photo_storage.sql',
    '0003_item_decisions.sql',
    '0004_list_photos.sql',
    '0005_meh_decision.sql',
    '0006_personal_tools.sql',
    '0007_workout_sessions.sql',
    '0008_workout_routines.sql',
    '0009_product_flow.sql',
    '0010_completion.sql',
    '0011_archive_tools.sql',
    '0012_collection_workspace.sql',
    '0013_item_context.sql',
    '0014_collection_archiving.sql',
    '0015_visit_context.sql',
    '0016_collection_templates.sql',
    '0017_capture_inbox.sql',
    '0018_taste_history.sql',
    '0019_record_connections.sql',
    '0020_photo_galleries.sql',
    '0021_cover_revisions.sql',
    '0022_memory_boards.sql',
    '0023_receipts.sql',
    '0024_activity_plans.sql',
    '0025_time_capsules.sql',
    '0026_private_spaces.sql',
    '0027_offline_queue.sql',
    '0028_unfiled_memories.sql',
    '0029_tried_items.sql',
    '0030_inbox_visits.sql',
    '0031_visit_trash.sql',
  ]) {
    if (file === '0009_product_flow.sql') {
      await platform.env.DB.prepare(
        "INSERT INTO lists (id, owner_id, name, kind, created_at, updated_at) VALUES ('pre-flow', 'migration', 'Old gym', 'activity', 1, 1)",
      ).run();
      await platform.env.DB.prepare(
        "INSERT INTO workout_sessions (id, list_id, owner_id, title, happened_on, planned_exercises, created_at, updated_at) VALUES ('old-visit', 'pre-flow', 'migration', 'Earlier visit', '2026-10-01', '[\"Row\"]', 1, 1)",
      ).run();
    }
    if (file === '0020_photo_galleries.sql') {
      const db = platform.env.DB;
      await db
        .prepare(
          "INSERT INTO lists(id,owner_id,name,kind,created_at,updated_at) VALUES(?,?,'Earlier photos','collection',1,1)",
        )
        .bind('a1111111-1111-4111-8111-111111111111', 'gallerymigration')
        .run();
      for (const [itemId, trashed] of [
        ['a2222222-2222-4222-8222-222222222222', null],
        ['a4444444-4444-4444-8444-444444444444', 1],
      ]) {
        await db
          .prepare(
            "INSERT INTO items(id,list_id,owner_id,title,trashed_at,created_at,updated_at) VALUES(?,'a1111111-1111-4111-8111-111111111111','gallerymigration','Earlier find',?,1,1)",
          )
          .bind(itemId, trashed)
          .run();
        await db
          .prepare(
            "INSERT INTO item_photos(item_id,owner_id,content_type,data,updated_at) VALUES(?,'gallerymigration','image/png',?,1)",
          )
          .bind(itemId, new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))
          .run();
      }
      await db
        .prepare(
          "INSERT INTO logs(id,list_id,item_id,owner_id,happened_on,created_at,updated_at) VALUES('a3333333-3333-4333-8333-333333333333','a1111111-1111-4111-8111-111111111111','a2222222-2222-4222-8222-222222222222','gallerymigration','2026-10-01',1,1)",
        )
        .run();
      await db
        .prepare(
          "INSERT INTO log_photos(log_id,owner_id,content_type,data,updated_at) VALUES('a3333333-3333-4333-8333-333333333333','gallerymigration','image/png',?,1)",
        )
        .bind(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))
        .run();
    }
    const migration = (await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8')).replaceAll(
      '\r\n',
      '\n',
    );
    for (const statement of migration
      .split(migration.includes('-- statement\n') ? '-- statement\n' : ';')
      .map((part) => part.trim())
      .filter(Boolean)) {
      await platform.env.DB.prepare(statement).run();
    }
  }
});

afterAll(async () => {
  await platform?.dispose();
});

async function call(
  path: string,
  user: string | null,
  method = 'GET',
  body?: unknown,
  origin = 'https://worth.test',
): Promise<Response> {
  return await app.request(
    `https://worth.test/api${path}`,
    {
      method,
      headers: {
        ...(user ? { Cookie: `preview_user=${user}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        Origin: origin,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    platform.env,
    platform.ctx,
  );
}

test('isolated sessions preserve archive ownership and never fall back to the domain cookie', async () => {
  const owner = 'sessionpilot';
  const list = await archiveCollection(owner, 'Private archive');
  const origin = 'https://worth.aidenjang.com';
  let id = owner;
  let status = 200;
  const fetch = vi.fn(async (request: Request) => {
    expect(request.url).toBe('https://accounts.internal/resolve');
    expect(request.headers.get('cookie')).toBeNull();
    expect(await request.json()).toEqual({ clientId: 'worth', token: 'x'.repeat(43) });
    return Response.json(
      status === 200
        ? { user: { id, email: id + '@example.test', displayName: id, emailVerified: true } }
        : { error: status === 401 ? 'INVALID_SESSION' : 'UNAVAILABLE' },
      { status },
    );
  });
  const env = { ...platform.env, APP_SESSIONS: 'isolated', ACCOUNTS: { fetch } } as unknown as Env;
  const legacy = 'platform_session=secret; preview_user=' + owner;
  const cookie = legacy + '; __Host-worth-session=' + 'x'.repeat(43);
  const path = '/api/lists/' + list.id;
  const read = (cookie: string) => app.request(origin + path, { headers: { cookie } }, env, platform.ctx);
  expect((await read(legacy)).status).toBe(401);
  expect(fetch).not.toHaveBeenCalled();
  const archive = await read(cookie);
  expect(archive.status).toBe(200);
  expect(await archive.text()).toContain('Private archive');
  id = 'someoneelse';
  expect((await read(cookie)).status).toBe(404);
  for (const expected of ['', owner]) {
    const changed = await app.request(
      origin + '/api/lists',
      {
        method: 'POST',
        headers: {
          cookie,
          origin,
          'Content-Type': 'application/json',
          ...(expected ? { 'X-Worth-Account': expected } : {}),
        },
        body: JSON.stringify({ name: 'Do not save', kind: 'collection' }),
      },
      env,
      platform.ctx,
    );
    expect(changed.status).toBe(409);
  }
  status = 503;
  expect((await read(cookie)).status).toBe(503);
  status = 401;
  expect((await read(cookie)).status).toBe(401);
  expect(fetch).toHaveBeenCalledTimes(6);
});

test('keeps expired sign-in codes out of the browser address and refuses broken configuration', async () => {
  const origin = 'https://worth.aidenjang.com';
  const env = { ...platform.env, APP_SESSIONS: 'isolated', ACCOUNTS: { fetch: vi.fn() } } as unknown as Env;
  const result = await app.request(origin + '/auth/callback?code=stale', {}, env, platform.ctx);
  expect(result.status).toBe(303);
  expect(result.headers.get('location')).toBe('/?signin=expired');
  expect(result.headers.get('cache-control')).toBe('no-store');
  expect(result.headers.get('referrer-policy')).toBe('no-referrer');
  const missing = await app.request(
    origin + '/api/me',
    { headers: { cookie: 'preview_user=sessionpilot' } },
    { ...env, ACCOUNTS: undefined } as unknown as Env,
    platform.ctx,
  );
  expect(missing.status).toBe(503);
});

async function archiveAction(listId: string, owner: string, body: unknown, key = crypto.randomUUID()) {
  return app.request(
    `https://worth.test/api/lists/${listId}/actions`,
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    },
    platform.env,
    platform.ctx,
  );
}

async function archiveCollection(owner: string, name: string) {
  const response = await call('/lists', owner, 'POST', { name, kind: 'collection' });
  expect(response.status).toBe(201);
  return ((await response.json()) as { list: ListDetail }).list;
}

async function archiveItem(owner: string, listId: string, title: string, extra = {}) {
  const response = await call(`/lists/${listId}/items`, owner, 'POST', { title, ...extra });
  expect(response.status).toBe(201);
  return ((await response.json()) as { item: Item }).item;
}

test('recall finds tried records, plans, and dislikes across fields and preserves them through filing and restore', async () => {
  const owner = 'archivejourney';
  const drinks = await archiveCollection(owner, 'Drinks');
  const snacks = await archiveCollection(owner, 'Snacks');
  const movies = await archiveCollection(owner, 'Movies');
  const film = await archiveItem(owner, movies.id, 'Arrival', { tried: true });
  const plan = await archiveItem(owner, movies.id, 'Perfect Days', { wantToTry: true });
  const legacy = await archiveItem(owner, movies.id, 'Earlier title');
  const bottle = await archiveItem(owner, drinks.id, 'Sample bottle', {
    type: 'Junmai ginjo',
    note: 'Too sweet for me.',
    decision: 'would_not_again',
    tried: true,
    context: { labels: ['sake'] },
  });
  const snack = await planCreate('/inbox', owner, {
    item: {
      title: 'Seaweed crackers',
      note: 'Very toasty.',
      tried: true,
      context: { labels: ['savory'] },
    },
  });
  expect(snack.status).toBe(201);
  const { entry } = await snack.json<{ entry: { id: string; revision: number } }>();
  const search = async (filter: string, who = owner) => {
    const response = await call(`/search?${filter}`, who);
    expect(response.status).toBe(200);
    return (await response.json<{ results: { id: string; title: string }[] }>()).results;
  };
  expect(await search('q=ginjo%20too%20sweet&call=would_not_again')).toEqual([
    expect.objectContaining({
      id: bottle.id,
      detail: 'Too sweet for me.',
      matches: { detail: 'Junmai ginjo', note: 'Too sweet for me.' },
      decision: 'would_not_again',
    }),
  ]);
  expect(await search('q=savory%20toasty&list=inbox')).toEqual([
    expect.objectContaining({
      id: entry.id,
      detail: 'Very toasty.',
      matches: { detail: 'savory', note: 'Very toasty.' },
    }),
  ]);
  expect(await search('q=ginjo%20sweet&call=would_not_again', 'archivestranger')).toEqual([]);
  expect((await search('call=would_not_again'))[0]).not.toHaveProperty('matches');
  expect(await search('status=want')).toEqual([expect.objectContaining({ id: plan.id, wantToTry: true })]);
  expect(await search(`status=tried&list=${movies.id}`)).toEqual([expect.objectContaining({ id: film.id })]);
  expect(await search('status=tried&list=inbox')).toEqual([expect.objectContaining({ id: entry.id })]);
  const labels = await (await call('/labels', owner)).json<{ labels: string[] }>();
  expect(labels.labels).toEqual(expect.arrayContaining(['sake', 'savory']));
  expect(await (await call('/labels', 'archivestranger')).json()).toEqual({ labels: [] });

  const marked = await call(`/items/${plan.id}`, owner, 'PATCH', { wantToTry: false, tried: true });
  expect(marked.status).toBe(200);
  expect((await marked.json<{ item: Item }>()).item).toMatchObject({
    id: plan.id,
    decision: null,
    tried: true,
    wantToTry: false,
    logCount: 0,
  });
  const filed = await planCreate(`/inbox/${entry.id}/file`, owner, {
    targetListId: snacks.id,
    expectedRevision: entry.revision,
  });
  expect(filed.ok).toBe(true);
  expect((await filed.json<{ item: Item }>()).item).toMatchObject({ title: 'Seaweed crackers', tried: true });
  expect(await search('status=want')).toEqual([]);
  const backup = await (await call('/export/records', owner)).json();
  const restore = await planCreate('/import', 'archivejourneyrestored', backup);
  expect(restore.status).toBe(201);
  const recalled = (await search('status=tried&scope=items', 'archivejourneyrestored')).map(
    ({ title }) => title,
  );
  expect(recalled).toEqual(
    expect.arrayContaining(['Arrival', 'Perfect Days', 'Sample bottle', 'Seaweed crackers']),
  );
  expect(recalled).not.toContain(legacy.title);
});

test('a year-sized archive preserves records on restore and exposes older search matches', async () => {
  const file = largeArchive(),
    owner = 'largearchive';
  const restored = await planCreate('/import', owner, file);
  expect(restored.status).toBe(201);
  const exported = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(exported.items).toHaveLength(360);
  expect(exported.logs).toHaveLength(file.logs.length);
  expect(exported.workoutSessions).toHaveLength(97);
  expect(exported.inbox).toHaveLength(12);
  const restoredAgain = await planCreate('/import', 'largearchiverestored', exported);
  expect(restoredAgain.status).toBe(201);
  const roundTrip = archiveFile.parse(await (await call('/export/records', 'largearchiverestored')).json());
  const contents = (archive: ArchiveFile) => ({
    names: archive.items.map((item) => [item.title, item.decision, item.note]).sort(),
    logs: archive.logs
      .map((log) => [log.title, log.happenedOn, log.exerciseSets, log.weightUnit, log.measurements])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    workouts: archive.workoutSessions.map((workout) => [workout.title, workout.status]).sort(),
    inbox: archive.inbox.map((entry) => entry.title).sort(),
  });
  expect(contents(roundTrip)).toEqual(contents(exported));
  expect(contents(exported)).toEqual(contents(file));
  const matches: string[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const response = await call(`/search?q=Cafe&scope=items&offset=${offset}`, owner);
    expect(response.status).toBe(200);
    const page = (await response.json()) as {
      results: { title: string; kind: string }[];
      nextOffset: number | null;
    };
    expect(page.results.every((result) => result.kind === 'item')).toBe(true);
    expect(page.results.length).toBeLessThanOrEqual(40);
    matches.push(...page.results.map((result) => result.title));
    expect(matches.length).toBeLessThanOrEqual(90);
    expect(page.nextOffset).toBeDefined();
    offset = page.nextOffset;
  }
  expect(new Set(matches).size).toBe(90);
  expect(matches).toContain('Cafe by the old cinema');
  expect((await call('/search?q=Bench&scope=exercises', owner)).status).toBe(400);
  expect(await (await call('/search?q=Bench&scope=logs', owner)).json()).toMatchObject({ results: [] });
  expect(await (await call('/search?q=Cafe', 'largearchiveintruder')).json()).toMatchObject({ results: [] });
  expect((await call('/search?q=Cafe&offset=-1', owner)).status).toBe(400);
});

test('a busy collection and a year of workouts retain complete source data and bounded home results', async () => {
  const owner = 'busyarchive';
  const file = largeArchive({ itemCount: 1000, workoutCount: 156, oneCollection: true });
  const restored = await planCreate('/import', owner, file);
  expect(restored.status).toBe(201);
  const overview = (await (await call('/overview', owner)).json()) as {
    lists: ListSummary[];
    recent: unknown[];
  };
  const places = overview.lists.find((list) => list.name === 'Places')!;
  expect(overview.lists.some((list) => list.kind === 'activity')).toBe(false);
  const timings: Record<string, number> = {};
  async function measured(path: string) {
    const start = performance.now();
    const response = await call(path, owner);
    expect(response.status).toBe(200);
    const result = await response.json();
    timings[path] = performance.now() - start;
    return result;
  }
  expect(places.itemCount).toBe(1000);
  expect(overview.recent.length).toBeLessThanOrEqual(12);
  const items = (await measured(`/lists/${places.id}/items`)) as { items: Item[] };
  expect(items.items).toHaveLength(1000);
  expect(items.items.find((item) => item.title === 'Cafe by the old cinema')).toMatchObject({
    logCount: 1,
    decision: 'favorite',
  });
  const backup = (await measured('/export/records')) as ArchiveFile;
  expect(backup.workoutSessions).toHaveLength(157);
  expect(backup.logs.filter((log) => log.title === 'Bench press')).toHaveLength(156);
  const preferences = (await measured('/preferences')) as Preferences;
  expect(
    preferences.groups.find(
      (group) => group.kind === 'collection' && group.listId === places.id && group.basis === 'records',
    ),
  ).toMatchObject({ favorite: 250, meh: 250, notAgain: 250, unrated: 250 });
  const isolated = await call(`/lists/${places.id}/items`, 'busyarchiveother');
  expect(isolated.status).toBe(404);
  if (process.env.WORTH_BUSY_QA) {
    await mkdir(process.env.WORTH_BUSY_QA, { recursive: true });
    await writeFile(`${process.env.WORTH_BUSY_QA}/database.json`, JSON.stringify(timings, null, 2));
  }
});

test('private context is owner scoped, safe to retry and preserved by merges, search and restore', async () => {
  const owner = 'contextowner';
  const list = await archiveCollection(owner, 'Keepsakes');
  const context = itemContext.parse({
    sourceUrl: 'https://example.test/edition',
    recommendedBy: 'Mina',
    whySaved: 'Pistachio expedition',
    followUp: 'Tell them about it',
    labels: ['small luxury'],
    stamps: ['worth the detour'],
    fields: [{ name: 'Edition', value: 'Second' }],
    purchase: { boughtOn: '2026-10-01', price: 0, currency: 'USD', returnBy: '2026-11-01', status: 'using' },
    loan: { direction: 'lent', person: 'Sam', returnBy: '2026-12-01' },
  });
  const item = await archiveItem(owner, list.id, 'A small find', {
    context,
    decision: 'meh',
    wantToTry: true,
  });
  expect(item.context).toEqual(context);
  expect(item.contextRevision).toBe(0);
  const next = { ...context, followUp: 'Told them. Worth it.' };
  const changed = await call(`/items/${item.id}`, owner, 'PATCH', {
    context: next,
    expectedContextRevision: 0,
  });
  expect(changed.status).toBe(200);
  expect(((await changed.json()) as { item: Item }).item.contextRevision).toBe(1);
  expect(
    (await call(`/items/${item.id}`, owner, 'PATCH', { context: next, expectedContextRevision: 0 })).status,
  ).toBe(200);
  expect(
    (
      await call(`/items/${item.id}`, owner, 'PATCH', {
        context: { ...context, whySaved: 'Stale edit' },
        expectedContextRevision: 0,
        note: 'Must not overwrite',
      })
    ).status,
  ).toBe(409);
  const same = ((await (await call(`/items/${item.id}`, owner)).json()) as { item: Item }).item;
  expect(same.context).toEqual(next);
  expect(same.note).toBe('');
  expect(
    (await call(`/items/${item.id}`, owner, 'PATCH', { context: {}, expectedContextRevision: 1 })).status,
  ).toBe(200);
  expect(
    (await call(`/items/${item.id}`, owner, 'PATCH', { context: {}, expectedContextRevision: 1 })).status,
  ).toBe(200);
  expect(
    (await call(`/items/${item.id}`, owner, 'PATCH', { context: next, expectedContextRevision: 2 })).status,
  ).toBe(200);
  expect((await call(`/items/${item.id}`, 'foreigncontext')).status).toBe(404);
  expect(
    (
      await call(`/items/${item.id}`, owner, 'PATCH', {
        context: { sourceUrl: 'javascript:alert(1)' },
        expectedContextRevision: 1,
      })
    ).status,
  ).toBe(400);
  const search = (await (await call('/search?q=Pistachio', owner)).json()) as {
    results: { id: string; detail: string }[];
  };
  expect(search.results).toContainEqual(
    expect.objectContaining({ id: item.id, detail: 'Pistachio expedition' }),
  );
  expect(
    (
      await call(`/lists/${list.id}/rank`, owner, 'PUT', {
        itemIds: [item.id],
        expectedRevision: list.rankRevision,
      })
    ).status,
  ).toBe(200);
  const shared = await call(`/lists/${list.id}/shares`, owner, 'POST', { limit: 'all' });
  expect(shared.status).toBe(201);
  const token = ((await shared.json()) as { token: string }).token;
  const publicText = await (await call(`/public/${token}`, null)).text();
  for (const privateValue of ['Mina', 'Sam', 'Pistachio', 'worth the detour', 'context'])
    expect(publicText).not.toContain(privateValue);
  const root = await archiveItem(owner, list.id, 'Main find');
  expect(
    (await archiveAction(list.id, owner, { action: 'merge', itemIds: [root.id, item.id], targetId: root.id }))
      .status,
  ).toBe(200);
  const merged = ((await (await call(`/items/${root.id}/merged`, owner)).json()) as { items: Item[] }).items;
  expect(merged.find((record) => record.id === item.id)?.context).toEqual(next);
  const file = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(file.items.find((record) => record.id === item.id)?.context).toEqual(next);
  const restored = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=contextrestored',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(file),
    },
    platform.env,
    platform.ctx,
  );
  expect(restored.status).toBe(201);
  const imported = archiveFile.parse(await (await call('/export/records', 'contextrestored')).json());
  expect(imported.items.find((record) => record.title === item.title)?.context).toEqual(next);
  await call(`/items/${root.id}`, owner, 'DELETE');
  expect(archiveFile.parse(await (await call('/export/records', owner)).json()).items).toHaveLength(0);
  expect(
    ((await (await call('/search?q=Pistachio', owner)).json()) as { results: unknown[] }).results,
  ).toHaveLength(0);
});

test('saved views and context rankings enforce owners and revisions and survive backup restore', async () => {
  const owner = 'workspaceowner';
  const list = await archiveCollection(owner, 'Context orders');
  const first = await archiveItem(owner, list.id, 'A');
  const second = await archiveItem(owner, list.id, 'B');
  const foreign = await archiveCollection('foreignworkspace', 'Other collection');
  const foreignItem = await archiveItem('foreignworkspace', foreign.id, 'Foreign');
  const workspace = {
    duplicateReviews: [{ id: crypto.randomUUID(), itemIds: [first.id, second.id] }],
    shelf: {
      ...emptyCollectionShelf,
      bookend: 'plant' as const,
      dedication: 'For rainy Sundays',
      keepsakeId: first.id,
      inscription: { itemId: second.id, text: 'The beginning of this shelf.' },
      paperCreature: true,
    },
    rankings: [{ id: crypto.randomUUID(), name: 'Best value', itemIds: [second.id, first.id] }],
    views: [
      {
        id: crypto.randomUUID(),
        name: 'New things',
        filters: {
          label: '',
          stamp: '',
          browse: 'want',
          search: '',
          type: 'all',
          rankFilter: 'all',
          decisionFilter: 'all',
          sort: 'name',
          addedSince: '',
          addedBefore: '',
          visits: 'all',
        },
      },
    ],
  };
  expect((await call(`/lists/${list.id}/workspace`, 'foreignworkspace')).status).toBe(404);
  expect(
    (await call(`/lists/${list.id}/workspace`, owner, 'PUT', { workspace, expectedRevision: 0 })).status,
  ).toBe(200);
  expect(
    (await call(`/lists/${list.id}/workspace`, owner, 'PUT', { workspace, expectedRevision: 0 })).status,
  ).toBe(409);
  const injected = { ...workspace, rankings: [{ ...workspace.rankings[0], itemIds: [foreignItem.id] }] };
  expect(
    (await call(`/lists/${list.id}/workspace`, owner, 'PUT', { workspace: injected, expectedRevision: 1 }))
      .status,
  ).toBe(409);
  for (const shelf of [
    { ...workspace.shelf, keepsakeId: foreignItem.id },
    { ...workspace.shelf, inscription: { itemId: foreignItem.id, text: 'Foreign' } },
  ])
    expect(
      (
        await call(`/lists/${list.id}/workspace`, owner, 'PUT', {
          workspace: { ...workspace, shelf },
          expectedRevision: 1,
        })
      ).status,
    ).toBe(409);
  expect(
    (
      await call(`/lists/${list.id}/workspace`, owner, 'PUT', {
        workspace: {
          ...workspace,
          duplicateReviews: [{ id: crypto.randomUUID(), itemIds: [first.id, foreignItem.id] }],
        },
        expectedRevision: 1,
      })
    ).status,
  ).toBe(409);
  const saved = await (await call(`/lists/${list.id}/workspace`, owner)).json();
  expect(saved).toEqual({ workspace, revision: 1 });
  const exported = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(exported.lists[0].workspace).toEqual(workspace);
  const restored = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=workspacerestored',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(exported),
    },
    platform.env,
    platform.ctx,
  );
  expect(restored.status).toBe(201);
  const restoredId = ((await restored.json()) as { ids: string[] }).ids[0];
  const importedItems = (
    (await (await call(`/lists/${restoredId}/items`, 'workspacerestored')).json()) as { items: Item[] }
  ).items;
  const imported = (
    (await (await call(`/lists/${restoredId}/workspace`, 'workspacerestored')).json()) as {
      workspace: typeof workspace;
    }
  ).workspace;
  expect(imported.rankings[0].itemIds).toEqual(
    ['B', 'A'].map((title) => importedItems.find((item) => item.title === title)!.id),
  );
  expect(imported.views[0].filters).toEqual(workspace.views[0].filters);
  expect(imported.duplicateReviews[0].id).not.toBe(workspace.duplicateReviews[0].id);
  expect(imported.duplicateReviews[0].itemIds).toEqual(
    ['A', 'B'].map((title) => importedItems.find((item) => item.title === title)!.id),
  );
  expect(imported.shelf).toEqual({
    ...workspace.shelf,
    keepsakeId: importedItems.find((item) => item.title === 'A')!.id,
    inscription: {
      ...workspace.shelf.inscription,
      itemId: importedItems.find((item) => item.title === 'B')!.id,
    },
  });
  expect((await call(`/lists/${list.id}`, owner)).status).toBe(200);
  await call(`/items/${second.id}`, owner, 'DELETE');
  const hidden = (
    (await (await call(`/lists/${list.id}/workspace`, owner)).json()) as { workspace: typeof workspace }
  ).workspace;
  expect(hidden.rankings[0].itemIds).toEqual([first.id]);
  expect(hidden.shelf.keepsakeId).toBe(first.id);
  expect(hidden.shelf.inscription).toBeNull();
  expect(hidden.duplicateReviews).toEqual([]);
  expect(
    archiveFile.parse(await (await call('/export/records', owner)).json()).lists[0].workspace.rankings[0]
      .itemIds,
  ).toEqual([first.id]);
  expect(
    ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list.rankedIds,
  ).toEqual([]);
  expect(
    ((await (await call(`/items/${first.id}`, owner)).json()) as { item: Item }).item.decision,
  ).toBeNull();
  await call(`/items/${first.id}`, owner, 'DELETE');
  expect(
    ((await (await call(`/lists/${list.id}/workspace`, owner)).json()) as { workspace: typeof workspace })
      .workspace.shelf.keepsakeId,
  ).toBeNull();
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'item', id: first.id }] })).status,
  ).toBe(200);
  expect(
    ((await (await call(`/lists/${list.id}/workspace`, owner)).json()) as { workspace: typeof workspace })
      .workspace.shelf.keepsakeId,
  ).toBe(first.id);
  await call(`/lists/${list.id}`, owner, 'DELETE');
  expect((await call(`/lists/${list.id}/workspace`, owner)).status).toBe(404);
});

test('Want to try is independent of calls, ranks and the revisit queue, including batch capture', async () => {
  const owner = 'wantowner';
  const list = await archiveCollection(owner, 'Future coffee');
  const item = await archiveItem(owner, list.id, 'Next coffee', {
    wantToTry: true,
    decision: 'meh',
    revisitQueued: true,
  });
  expect(item).toMatchObject({ wantToTry: true, decision: 'meh', revisitQueued: true });
  await call(`/lists/${list.id}/rank`, owner, 'PUT', {
    itemIds: [item.id],
    expectedRevision: list.rankRevision,
  });
  const changed = await call(`/items/${item.id}`, owner, 'PATCH', { wantToTry: false });
  expect(((await changed.json()) as { item: Item }).item).toMatchObject({
    wantToTry: false,
    decision: 'meh',
    revisitQueued: true,
  });
  expect(
    ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list.rankedIds,
  ).toEqual([item.id]);
  const batch = await call(`/lists/${list.id}/items/batch`, owner, 'POST', {
    titles: ['Later', 'Eventually'],
    wantToTry: true,
  });
  expect(batch.status).toBe(201);
  expect(
    ((await batch.json()) as { items: Item[] }).items.every((i) => i.wantToTry && i.decision === null),
  ).toBe(true);
});

test('Trash hides records everywhere and restores photos, history and parent relationships', async () => {
  const owner = 'trashowner';
  const list = await archiveCollection(owner, 'Hidden archive');
  const item = await archiveItem(owner, list.id, 'Recoverable item', {
    note: 'Private memory',
    decision: 'favorite',
  });
  await call(`/lists/${list.id}/rank`, owner, 'PUT', {
    itemIds: [item.id],
    expectedRevision: list.rankRevision,
  });
  const log = (
    (await (
      await call(`/lists/${list.id}/logs`, owner, 'POST', {
        itemId: item.id,
        happenedOn: '2026-10-10',
        note: 'First visit',
      })
    ).json()) as { log: { id: string } }
  ).log;
  expect((await galleryUpload(owner, 'items', item.id, crypto.randomUUID(), 0)).status).toBe(200);
  expect((await call(`/items/${item.id}`, owner, 'DELETE')).status).toBe(204);
  for (const path of [`/items/${item.id}`, `/items/${item.id}/photo`, `/logs/${log.id}`])
    expect((await call(path, owner)).status).toBe(404);
  expect(((await (await call(`/lists/${list.id}/logs`, owner)).json()) as { logs: unknown[] }).logs).toEqual(
    [],
  );
  expect(JSON.stringify(await (await call('/search?q=Recoverable', owner)).json())).not.toContain(item.id);
  const exported = (await (await call('/export/records', owner)).json()) as ArchiveFile;
  expect(exported.items).toEqual([]);
  expect(exported.logs).toEqual([]);
  const trashBackup = await call('/export/backup', owner);
  expect(trashBackup.status).toBe(200);
  expect(((await trashBackup.json()) as ArchiveFile).photos).toEqual([]);
  expect(
    (await call('/trash/restore', 'intruder', 'POST', { entries: [{ kind: 'item', id: item.id }] })).status,
  ).toBe(404);
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'item', id: item.id }] })).status,
  ).toBe(200);
  expect((await call(`/items/${item.id}/photo`, owner)).status).toBe(200);
  expect(
    ((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items[0],
  ).toMatchObject({ id: item.id, note: 'Private memory', logCount: 1 });
  expect(
    ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list.rankedIds,
  ).toEqual([]);
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'item', id: item.id }] })).status,
  ).toBe(200);
  const ranked = ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list;
  await call(`/lists/${list.id}/rank`, owner, 'PUT', {
    itemIds: [item.id],
    expectedRevision: ranked.rankRevision,
  });
  const share = (await (await call(`/lists/${list.id}/shares`, owner, 'POST', { limit: 'all' })).json()) as {
    token: string;
  };
  await call(`/lists/${list.id}`, owner, 'DELETE');
  expect((await call(`/items/${item.id}`, owner)).status).toBe(404);
  expect((await call(`/public/${share.token}`, null)).status).toBe(404);
  await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'list', id: list.id }] });
  expect((await call(`/public/${share.token}`, null)).status).toBe(404);
  expect(
    ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list.rankedIds,
  ).toEqual([item.id]);
});

test('bulk moves and merges preserve originals, photos, visits, exports and retry safety', async () => {
  const owner = 'mergeowner';
  const list = await archiveCollection(owner, 'Before');
  const destination = await archiveCollection(owner, 'After');
  const main = await archiveItem(owner, list.id, 'Coffee', { decision: 'favorite', note: 'Main note' });
  const source = await archiveItem(owner, list.id, 'COFFEE', {
    decision: 'meh',
    note: 'Original note',
    wantToTry: true,
  });
  const photo = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );
  for (const item of [main, source])
    expect(
      (await galleryUpload(owner, 'items', item.id, crypto.randomUUID(), 0, new Uint8Array(photo))).status,
    ).toBe(200);
  await call(`/lists/${list.id}/logs`, owner, 'POST', {
    itemId: source.id,
    happenedOn: '2026-10-10',
    note: 'Original visit',
  });
  await call(`/lists/${list.id}/rank`, owner, 'PUT', {
    itemIds: [source.id, main.id],
    expectedRevision: list.rankRevision,
  });
  const key = crypto.randomUUID();
  const merge = { action: 'merge', itemIds: [main.id, source.id], targetId: main.id };
  expect((await archiveAction(list.id, owner, merge, key)).status).toBe(200);
  expect((await archiveAction(list.id, owner, merge, key)).status).toBe(200);
  expect((await archiveAction(list.id, owner, { ...merge, targetId: source.id }, key)).status).toBe(409);
  const merged = ((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items;
  expect(merged).toHaveLength(1);
  expect(merged[0]).toMatchObject({
    id: main.id,
    note: 'Main note',
    decision: 'favorite',
    logCount: 1,
    mergedIds: [source.id],
  });
  const foundOriginal = await call('/search?q=Original', owner);
  expect(foundOriginal.status).toBe(200);
  expect(JSON.stringify(await foundOriginal.json())).toContain(main.id);
  expect((await call(`/items/${source.id}`, owner)).status).toBe(404);
  expect((await call(`/items/${source.id}/photo`, owner)).status).toBe(200);
  expect((await call(`/items/${source.id}/photo`, 'intruder')).status).toBe(404);
  expect(
    ((await (await call(`/items/${main.id}/merged`, owner)).json()) as { items: Item[] }).items[0],
  ).toMatchObject({ id: source.id, note: 'Original note', decision: 'meh', wantToTry: true });
  const moveKey = crypto.randomUUID();
  const move = { action: 'move', itemIds: [main.id], destinationId: destination.id };
  expect((await archiveAction(list.id, owner, move, moveKey)).status).toBe(200);
  expect((await archiveAction(list.id, owner, move, moveKey)).status).toBe(200);
  const backupResponse = await call('/export/backup', owner);
  expect(backupResponse.status).toBe(200);
  const backup = (await backupResponse.json()) as ArchiveFile;
  expect(archiveFile.safeParse(backup).success).toBe(true);
  expect(backup.items).toHaveLength(2);
  expect(backup.photos).toHaveLength(2);
  expect(backup.items.find((i) => i.id === source.id)).toMatchObject({
    mergedIntoId: main.id,
    listId: destination.id,
  });
  expect(backup.logs[0]).toMatchObject({ itemId: source.id, listId: destination.id, note: 'Original visit' });
  const restored = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=importmerge',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(backup),
    },
    platform.env,
    platform.ctx,
  );
  expect(restored.status).toBe(201);
  const imported = (await (await call('/export/records', 'importmerge')).json()) as ArchiveFile;
  expect(imported.items.filter((i) => i.mergedIntoId)).toHaveLength(1);
  expect((await call(`/items/${main.id}/separate/${source.id}`, owner, 'POST', {})).status).toBe(200);
  expect((await call(`/items/${main.id}/separate/${source.id}`, owner, 'POST', {})).status).toBe(200);
  expect(
    ((await (await call(`/lists/${destination.id}/items`, owner)).json()) as { items: Item[] }).items,
  ).toHaveLength(2);
  expect(((await (await call(`/items/${source.id}`, owner)).json()) as { item: Item }).item.logCount).toBe(1);
});

test('bulk operations reject foreign items and destinations without partial writes', async () => {
  const list = await archiveCollection('bulkowner', 'Mine');
  const item = await archiveItem('bulkowner', list.id, 'Keep me');
  const foreign = await archiveCollection('foreignowner', 'Other');
  const theirs = await archiveItem('foreignowner', foreign.id, 'Not mine');
  expect(
    (await archiveAction(list.id, 'bulkowner', { action: 'trash', itemIds: [item.id, theirs.id] })).status,
  ).toBe(404);
  expect((await call(`/items/${item.id}`, 'bulkowner')).status).toBe(200);
  expect(
    (
      await archiveAction(list.id, 'bulkowner', {
        action: 'move',
        itemIds: [item.id],
        destinationId: foreign.id,
      })
    ).status,
  ).toBe(404);
  expect(
    (await archiveAction(list.id, 'foreignowner', { action: 'queue', itemIds: [item.id], value: true }))
      .status,
  ).toBe(404);
  expect(
    ((await (await call(`/items/${item.id}`, 'bulkowner')).json()) as { item: Item }).item.revisitQueued,
  ).toBe(false);
});

test('100-item Trash and Undo stay atomic and expired records cannot be restored', async () => {
  const owner = 'hundredowner';
  const list = await archiveCollection(owner, 'Hundred');
  const ids = Array.from({ length: 100 }, () => crypto.randomUUID());
  await platform.env.DB.prepare(
    "INSERT INTO items (id, list_id, owner_id, title, created_at, updated_at) SELECT value, ?, ?, 'A record', 1, 1 FROM json_each(?)",
  )
    .bind(list.id, owner, JSON.stringify(ids))
    .run();
  expect((await archiveAction(list.id, owner, { action: 'trash', itemIds: ids })).status).toBe(200);
  expect(((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items).toEqual(
    [],
  );
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: ids.map((id) => ({ kind: 'item', id })) }))
      .status,
  ).toBe(200);
  expect(
    ((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items,
  ).toHaveLength(100);
  await platform.env.DB.prepare('UPDATE items SET trashed_at = ? WHERE id = ?')
    .bind(Date.now() - 31 * 86400000, ids[0])
    .run();
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'item', id: ids[0] }] })).status,
  ).toBe(410);
  await call('/trash', owner);
  expect(await platform.env.DB.prepare('SELECT id FROM items WHERE id = ?').bind(ids[0]).first()).toBeNull();
});

test('private records stay owner-scoped and public snapshots exclude notes', async () => {
  const unauthenticated = await call('/lists', null);
  expect(unauthenticated.status).toBe(401);
  expect(unauthenticated.headers.get('Cache-Control')).toContain('no-store');

  const createdList = await call('/lists', 'alice', 'POST', {
    name: 'Drinks',
    kind: 'collection',
    description: 'Good pours',
  });
  expect(createdList.status).toBe(201);
  const list = ((await createdList.json()) as { list: { id: string; rankRevision: number } }).list;

  const createdItem = await call(`/lists/${list.id}/items`, 'alice', 'POST', {
    title: 'Booker’s Bourbon',
    type: 'Whiskey',
    note: 'Private tasting note',
    decision: 'favorite',
    startedOn: null,
    endedOn: null,
  });
  expect(createdItem.status).toBe(201);
  const item = ((await createdItem.json()) as { item: { id: string } }).item;

  const listSearch = await call('/search?q=drinks', 'alice');
  expect(listSearch.status).toBe(200);
  expect(((await listSearch.json()) as { results: unknown[] }).results).toContainEqual(
    expect.objectContaining({ id: list.id, kind: 'list', title: 'Drinks' }),
  );

  expect((await call(`/lists/${list.id}`, 'bob')).status).toBe(404);
  expect((await call(`/items/${item.id}`, 'bob')).status).toBe(404);
  expect(((await call('/lists', 'bob').then((res) => res.json())) as { lists: unknown[] }).lists).toEqual([]);
  expect(
    (await call(`/lists/${list.id}/rank`, 'bob', 'PUT', { itemIds: [item.id], expectedRevision: 0 })).status,
  ).toBe(404);

  const ranked = await call(`/lists/${list.id}/rank`, 'alice', 'PUT', {
    itemIds: [item.id],
    expectedRevision: list.rankRevision,
  });
  expect(ranked.status).toBe(200);
  const rankedOverview = (await (await call('/overview', 'alice')).json()) as {
    favorites: { itemId: string; listName: string }[];
    ranked: { itemId: string; listName: string; rank: number }[];
  };
  expect(rankedOverview.ranked).toContainEqual(
    expect.objectContaining({ itemId: item.id, listName: 'Drinks', rank: 1 }),
  );
  expect(rankedOverview.favorites).toContainEqual(
    expect.objectContaining({ itemId: item.id, listName: 'Drinks' }),
  );
  const listSummaries = (await (await call('/lists', 'alice')).json()) as {
    lists: { id: string; rankedCount: number; favoriteCount: number }[];
  };
  expect(listSummaries.lists).toContainEqual(
    expect.objectContaining({ id: list.id, rankedCount: 1, favoriteCount: 1 }),
  );

  const changedDecision = await call(`/items/${item.id}`, 'alice', 'PATCH', {
    decision: 'would_not_again',
  });
  expect(changedDecision.status).toBe(200);
  expect(((await changedDecision.json()) as { item: { decision: string | null } }).item.decision).toBe(
    'would_not_again',
  );
  const noFavorites = (await (await call('/overview', 'alice')).json()) as {
    favorites: unknown[];
    notAgain: { itemId: string; listName: string }[];
  };
  expect(noFavorites.favorites).toEqual([]);
  expect(noFavorites.notAgain).toContainEqual(
    expect.objectContaining({ itemId: item.id, listName: 'Drinks' }),
  );
  expect((await call(`/items/${item.id}`, 'alice', 'PATCH', { decision: 'maybe' })).status).toBe(400);

  const revisit = await call(`/lists/${list.id}/logs`, 'alice', 'POST', {
    itemId: item.id,
    title: '',
    happenedOn: '2026-09-28',
    note: 'The finish held up better the second time.',
    amount: null,
    unit: '',
    sets: null,
    reps: null,
  });
  expect(revisit.status).toBe(201);
  const revisitLog = ((await revisit.json()) as { log: { id: string } }).log;
  const revisitSearch = await call('/search?q=finish', 'alice');
  expect(revisitSearch.status).toBe(200);
  expect(((await revisitSearch.json()) as { results: unknown[] }).results).toContainEqual(
    expect.objectContaining({ id: revisitLog.id, kind: 'log', title: 'Booker’s Bourbon' }),
  );
  expect(((await (await call('/search?q=finish', 'bob')).json()) as { results: unknown[] }).results).toEqual(
    [],
  );

  const createdShare = await call(`/lists/${list.id}/shares`, 'alice', 'POST', { limit: 5 });
  expect(createdShare.status).toBe(201);
  const { token, id, expiresAt } = (await createdShare.json()) as {
    token: string;
    id: string;
    expiresAt: number;
  };
  expect(expiresAt - Date.now()).toBeGreaterThan(6 * 24 * 60 * 60 * 1000);
  expect(expiresAt - Date.now()).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000);
  const publicResponse = await call(`/public/${token}`, null);
  expect(publicResponse.status).toBe(200);
  const snapshot = await publicResponse.text();
  expect(snapshot).toContain('Booker’s Bourbon');
  expect(snapshot).not.toContain('Private tasting note');
  expect(snapshot).not.toContain(item.id);

  await platform.env.DB.prepare('UPDATE shares SET expires_at = ? WHERE id = ?')
    .bind(Date.now() - 1, id)
    .run();
  expect((await call(`/public/${token}`, null)).status).toBe(404);

  expect((await call(`/shares/${id}`, 'bob', 'DELETE')).status).toBe(404);
  expect((await call(`/shares/${id}`, 'alice', 'DELETE')).status).toBe(204);
  expect((await call(`/public/${token}`, null)).status).toBe(404);

  expect((await call(`/items/${item.id}`, 'alice', 'DELETE')).status).toBe(204);
  const refreshed = await call(`/lists/${list.id}`, 'alice');
  expect(((await refreshed.json()) as { list: { rankedIds: string[] } }).list.rankedIds).toEqual([]);
});

test('cross-origin writes fail before reaching private data', async () => {
  const response = await call(
    '/lists',
    'alice',
    'POST',
    {
      name: 'Unexpected',
      kind: 'collection',
      description: '',
    },
    'https://elsewhere.test',
  );
  expect(response.status).toBe(403);
  expect(response.headers.get('Cache-Control')).toContain('no-store');
});

test('batch capture keeps several title-only collection items together', async () => {
  const createdList = await call('/lists', 'batch-capture', 'POST', {
    name: 'Films',
    kind: 'collection',
    description: '',
  });
  const list = ((await createdList.json()) as { list: { id: string } }).list;
  const response = await call(`/lists/${list.id}/items/batch`, 'batch-capture', 'POST', {
    titles: ['Heat', 'The Third Man', 'Portrait of a Lady on Fire'],
  });
  expect(response.status).toBe(201);
  expect(
    ((await response.json()) as { items: { title: string; type: string; note: string }[] }).items,
  ).toEqual([
    expect.objectContaining({ title: 'Heat', type: '', note: '' }),
    expect.objectContaining({ title: 'The Third Man', type: '', note: '' }),
    expect.objectContaining({ title: 'Portrait of a Lady on Fire', type: '', note: '' }),
  ]);
  const overview = (await (await call('/overview', 'batch-capture')).json()) as {
    recent: { title: string; recordKind: string; itemId: string | null }[];
  };
  expect(overview.recent).toContainEqual(
    expect.objectContaining({ title: 'Heat', recordKind: 'item', itemId: expect.any(String) }),
  );

  expect(
    (
      await call(`/lists/${list.id}/items/batch`, 'batch-capture', 'POST', {
        titles: ['Heat', 'heat'],
      })
    ).status,
  ).toBe(400);

  const activityList = await legacyList('batch');
  expect(
    (
      await call(`/lists/${activityList.id}/items/batch`, 'batch', 'POST', {
        titles: ['Morning run'],
      })
    ).status,
  ).toBe(400);
});

test('patterns summarize only the signed-in owner’s archive', async () => {
  const createdList = await call('/lists', 'patterns', 'POST', {
    name: 'Places',
    kind: 'collection',
    description: '',
  });
  const list = ((await createdList.json()) as { list: { id: string; rankRevision: number } }).list;
  const createdItem = await call(`/lists/${list.id}/items`, 'patterns', 'POST', {
    title: 'Cafe Maki',
    type: 'Cafe',
    note: '',
    decision: 'favorite',
    startedOn: null,
    endedOn: null,
  });
  const item = ((await createdItem.json()) as { item: { id: string } }).item;
  expect(
    (
      await call(`/lists/${list.id}/rank`, 'patterns', 'PUT', {
        itemIds: [item.id],
        expectedRevision: list.rankRevision,
      })
    ).status,
  ).toBe(200);
  for (const happenedOn of ['2026-09-01', '2026-09-15']) {
    expect(
      (
        await call(`/lists/${list.id}/logs`, 'patterns', 'POST', {
          itemId: item.id,
          title: '',
          happenedOn,
          note: '',
          amount: null,
          unit: '',
          sets: null,
          reps: null,
        })
      ).status,
    ).toBe(201);
  }
  const newerList = await call('/lists', 'patterns', 'POST', {
    name: 'Wines',
    kind: 'collection',
    description: '',
  });
  const newer = ((await newerList.json()) as { list: { id: string } }).list;
  expect(
    (
      await call(`/lists/${list.id}`, 'patterns', 'PATCH', {
        description: 'Updated after Wines was created.',
      })
    ).status,
  ).toBe(200);

  const response = await call('/patterns', 'patterns');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(
    expect.objectContaining({
      totalRecords: 3,
      totalCollections: 2,
      rankedItemCount: 1,
      revisitCount: 2,
      favoriteCount: 1,
      notAgainCount: 0,
      mostReturned: expect.objectContaining({ title: 'Cafe Maki', count: 2 }),
      newestCollection: expect.objectContaining({ id: newer.id, name: 'Wines', itemCount: 0 }),
      lastTouchedCollection: expect.objectContaining({ id: list.id, name: 'Places', itemCount: 1 }),
      mostKeptCollection: expect.objectContaining({ id: list.id, name: 'Places', itemCount: 1 }),
    }),
  );
  expect((await call('/patterns', 'someoneelse')).status).toBe(200);
  expect(
    (await (await call('/patterns', 'someoneelse')).json()) as {
      totalRecords: number;
      mostReturned: unknown;
    },
  ).toEqual(
    expect.objectContaining({
      totalRecords: 0,
      mostReturned: null,
      lastTouchedCollection: null,
      mostKeptCollection: null,
    }),
  );
});

test('record exports are owner-scoped and do not include photo binaries', async () => {
  const createdList = await call('/lists', 'exporter', 'POST', {
    name: 'Wines',
    kind: 'collection',
    description: '',
  });
  const list = ((await createdList.json()) as { list: { id: string } }).list;

  const createdItem = await call(`/lists/${list.id}/items`, 'exporter', 'POST', {
    title: 'Ridge Monte Bello',
    type: 'Cabernet',
    note: 'Save for a long dinner.',
    decision: 'favorite',
    startedOn: null,
    endedOn: null,
  });
  const item = ((await createdItem.json()) as { item: { id: string } }).item;
  const createdLog = await call(`/lists/${list.id}/logs`, 'exporter', 'POST', {
    itemId: item.id,
    title: 'Opened with friends',
    happenedOn: '2026-09-28',
    note: '',
    amount: null,
    unit: '',
    sets: null,
    reps: null,
  });
  expect(createdLog.status).toBe(201);

  const response = await call('/export/records', 'exporter');
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('application/json');
  expect(response.headers.get('content-disposition')).toMatch(
    /^attachment; filename="worth-records-\d{4}-\d{2}-\d{2}\.json"$/,
  );

  const exported = (await response.json()) as {
    schemaVersion: number;
    photosExcluded: boolean;
    lists: Array<{ id: string }>;
    items: Array<{ title: string; decision: string | null; note: string }>;
    logs: Array<{ title: string; hasPhoto: boolean }>;
  };
  expect(exported.schemaVersion).toBe(11);
  expect(exported.photosExcluded).toBe(true);
  expect(exported.lists).toEqual([expect.objectContaining({ id: list.id })]);
  expect(exported.items).toEqual([
    expect.objectContaining({
      title: 'Ridge Monte Bello',
      decision: 'favorite',
      note: 'Save for a long dinner.',
    }),
  ]);
  expect(exported.logs).toEqual([expect.objectContaining({ title: 'Opened with friends', hasPhoto: false })]);

  const otherOwner = await call('/export/records', 'someoneelse');
  const otherExport = (await otherOwner.json()) as { lists: unknown[]; items: unknown[]; logs: unknown[] };
  expect(otherExport.lists).toEqual([]);
  expect(otherExport.items).toEqual([]);
  expect(otherExport.logs).toEqual([]);
});

test('photos stay private, validate uploads, and remain recoverable in Trash', async () => {
  const createdList = await call('/lists', 'alice', 'POST', {
    name: 'Photos',
    kind: 'collection',
    description: '',
  });
  const list = ((await createdList.json()) as { list: { id: string } }).list;
  const createdItem = await call(`/lists/${list.id}/items`, 'alice', 'POST', {
    title: 'A good night',
    type: '',
    note: '',
    startedOn: null,
    endedOn: null,
  });
  const item = ((await createdItem.json()) as { item: { id: string } }).item;
  const path = `/items/${item.id}/photo`;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pJ8AAAAASUVORK5CYII=',
    'base64',
  );

  async function upload(user: string, bytes: Uint8Array, contentType = 'image/png') {
    return await app.request(
      `https://worth.test/api${path}`,
      {
        method: 'PUT',
        headers: {
          Cookie: `preview_user=${user}`,
          Origin: 'https://worth.test',
          'Content-Type': contentType,
        },
        body: new Blob([new Uint8Array(bytes)], { type: contentType }),
      },
      platform.env,
      platform.ctx,
    );
  }

  expect((await upload('bob', png)).status).toBe(404);
  expect((await upload('alice', png, 'image/jpeg')).status).toBe(415);
  expect((await upload('alice', new Uint8Array(900_001))).status).toBe(413);
  await platform.env.DB.prepare('UPDATE lists SET updated_at = 0 WHERE id = ?').bind(list.id).run();
  expect((await upload('alice', png)).status).toBe(200);
  const listAfterPhotoUpload = (await (await call(`/lists/${list.id}`, 'alice')).json()) as {
    list: { updatedAt: number };
  };
  expect(listAfterPhotoUpload.list.updatedAt).toBeGreaterThan(0);

  const ownerPhoto = await call(path, 'alice');
  expect(ownerPhoto.status).toBe(200);
  expect(ownerPhoto.headers.get('Content-Type')).toBe('image/png');
  expect(Buffer.from(await ownerPhoto.arrayBuffer())).toEqual(png);
  expect((await call(path, 'bob')).status).toBe(404);
  expect((await call(path, null)).status).toBe(401);

  const itemResponse = await call(`/items/${item.id}`, 'alice');
  expect(((await itemResponse.json()) as { item: { hasPhoto: boolean } }).item.hasPhoto).toBe(true);

  const coverPath = `/lists/${list.id}/cover`;
  async function uploadCover(user: string, bytes: Uint8Array, contentType = 'image/png') {
    return await app.request(
      `https://worth.test/api${coverPath}`,
      {
        method: 'PUT',
        headers: {
          Cookie: `preview_user=${user}`,
          Origin: 'https://worth.test',
          'Content-Type': contentType,
        },
        body: new Blob([new Uint8Array(bytes)], { type: contentType }),
      },
      platform.env,
      platform.ctx,
    );
  }

  expect((await uploadCover('bob', png)).status).toBe(404);
  expect((await uploadCover('alice', png, 'image/jpeg')).status).toBe(415);
  expect((await uploadCover('alice', png)).status).toBe(200);
  const listAfterCoverUpload = (await (await call(`/lists/${list.id}`, 'alice')).json()) as {
    list: { hasCoverPhoto: boolean };
  };
  expect(listAfterCoverUpload.list.hasCoverPhoto).toBe(true);
  expect((await call(coverPath, 'bob')).status).toBe(404);
  const coverResponse = await call(coverPath, 'alice');
  expect(coverResponse.headers.get('Cache-Control')).toContain('private');
  expect(Buffer.from(await coverResponse.arrayBuffer())).toEqual(png);
  expect((await call(coverPath, 'alice', 'DELETE')).status).toBe(204);
  const listAfterCoverRemoval = (await (await call(`/lists/${list.id}`, 'alice')).json()) as {
    list: { hasCoverPhoto: boolean };
  };
  expect(listAfterCoverRemoval.list.hasCoverPhoto).toBe(false);

  expect((await call(`/items/${item.id}`, 'alice', 'DELETE')).status).toBe(204);
  expect((await call(path, 'alice')).status).toBe(404);
  const row = await platform.env.DB.prepare('SELECT item_id FROM item_photos WHERE item_id = ?')
    .bind(item.id)
    .first();
  expect(row).toMatchObject({ item_id: item.id });
  await platform.env.DB.prepare('UPDATE items SET trashed_at = ? WHERE id = ?')
    .bind(Date.now() - 31 * 86400000, item.id)
    .run();
  await call('/trash', 'alice');
  expect(
    await platform.env.DB.prepare('SELECT item_id FROM item_photos WHERE item_id = ?').bind(item.id).first(),
  ).toBeNull();
});

async function legacyList(owner: string) {
  const id = crypto.randomUUID();
  await platform.env.DB.prepare(
    "INSERT INTO lists (id,owner_id,name,kind,created_at,updated_at) VALUES (?,?,'Old gym','activity',1,1)",
  )
    .bind(id, owner)
    .run();
  return { id };
}
test('retired activity remains private and exportable without offering new training sessions', async () => {
  const owner = 'retired';
  const { id } = await legacyList(owner);
  await platform.env.DB.prepare(
    "INSERT INTO logs(id,list_id,owner_id,title,happened_on,created_at,updated_at) VALUES(?,?,?,'Old workout','2024-01-01',1,1)",
  )
    .bind(crypto.randomUUID(), id, owner)
    .run();
  expect(await offlineCopy(owner)).toMatchObject({ lists: [], records: [] });
  expect(await (await call('/year-review?year=2024', owner)).json()).toMatchObject({
    saved: 0,
    visits: 0,
    years: [],
  });
  expect((await call('/lists', owner, 'POST', { kind: 'activity', name: 'Gym' })).status).toBe(400);
  expect(
    (await call(`/lists/${id}/logs`, owner, 'POST', { title: 'Bench', happenedOn: '2026-01-01' })).status,
  ).toBe(400);
  for (const path of ['workouts', 'routines', 'exercise-aliases'])
    expect((await call(`/lists/${id}/${path}`, owner, 'POST', {})).status).toBe(404);
  expect((await call(`/lists/${id}/logs`, 'outsider')).status).toBe(404);
  expect(await (await call('/lists', owner)).json()).toEqual({ lists: [] });
  expect(await (await call('/export/records', owner)).json()).toMatchObject({ lists: [{ id }] });
});

test('Meh is explicit, reversible, owner-scoped, and independent of rank', async () => {
  const list = (
    (await (await call('/lists', 'neutral', 'POST', { name: 'Coffee', kind: 'collection' })).json()) as {
      list: { id: string };
    }
  ).list;
  const item = (
    (await (await call(`/lists/${list.id}/items`, 'neutral', 'POST', { title: 'Cold brew' })).json()) as {
      item: { id: string; decision: string | null };
    }
  ).item;
  expect(item.decision).toBeNull();
  expect((await call(`/items/${item.id}`, 'other', 'PATCH', { decision: 'meh' })).status).toBe(404);
  const updated = (
    (await (await call(`/items/${item.id}`, 'neutral', 'PATCH', { decision: 'meh' })).json()) as {
      item: { decision: string };
    }
  ).item;
  expect(updated.decision).toBe('meh');
  expect((await (await call(`/lists/${list.id}`, 'neutral')).json()) as unknown).toMatchObject({
    list: { rankedIds: [], rankRevision: 0 },
  });
  expect(
    (await call(`/lists/${list.id}/rank`, 'neutral', 'PUT', { itemIds: [item.id], expectedRevision: 0 }))
      .status,
  ).toBe(200);
  expect((await (await call('/overview', 'neutral')).json()) as unknown).toMatchObject({
    favorites: [],
    notAgain: [],
    recent: [expect.objectContaining({ itemId: item.id, decision: 'meh' })],
  });
  expect((await (await call('/patterns', 'neutral')).json()) as unknown).toMatchObject({
    mehCount: 1,
    favoriteCount: 0,
    notAgainCount: 0,
  });
  expect((await (await call('/export/records', 'neutral')).json()) as unknown).toMatchObject({
    items: [expect.objectContaining({ decision: 'meh' })],
  });
  const shared = (await (await call(`/lists/${list.id}/shares`, 'neutral', 'POST', { limit: 5 })).json()) as {
    share: { token: string };
    token: string;
  };
  // The existing share contract contains ranked names/types only, never calls.
  const token = shared.token ?? shared.share?.token;
  const snapshot = await call(`/public/${token}`, null);
  expect(snapshot.status).toBe(200);
  expect(JSON.stringify(await snapshot.json())).not.toContain('meh');
  expect((await call(`/items/${item.id}`, 'neutral', 'PATCH', { decision: null })).status).toBe(200);
  expect((await (await call(`/lists/${list.id}`, 'neutral')).json()) as unknown).toMatchObject({
    list: { rankedIds: [item.id], rankRevision: 1 },
  });
  expect((await (await call('/patterns', 'neutral')).json()) as unknown).toMatchObject({ mehCount: 0 });
});

test('collection artwork persists and only its owner can change it', async () => {
  const art = { object: 'snack', tone: 'clay' };
  const created = await call('/lists', 'tools', 'POST', {
    name: 'Small things',
    kind: 'collection',
    artwork: art,
  });
  expect(created.status).toBe(201);
  const { list } = (await created.json()) as { list: { id: string; artwork: unknown } };
  expect(list.artwork).toEqual(art);
  const renamed = await call(`/lists/${list.id}`, 'tools', 'PATCH', { name: 'Still small' });
  expect(((await renamed.json()) as { list: { artwork: unknown } }).list.artwork).toEqual(art);
  expect((await call(`/lists/${list.id}`, 'other', 'PATCH', { artwork: null })).status).toBe(404);
  expect(
    (await call(`/lists/${list.id}`, 'tools', 'PATCH', { artwork: { object: 'invalid', tone: 'sage' } }))
      .status,
  ).toBe(400);
  const cleared = await call(`/lists/${list.id}`, 'tools', 'PATCH', { artwork: null });
  expect(((await cleared.json()) as { list: { artwork: unknown } }).list.artwork).toBeNull();
});
const productRequest = call;
type ProductTestBody = {
  list: import('../src/shared/models').ListDetail;
  item: import('../src/shared/models').Item;
  log: import('../src/shared/models').Log;
  logs: import('../src/shared/models').Log[];
  items: import('../src/shared/models').Item[];
  results: import('../src/shared/models').SearchResult[];
};
test('product flow preserves queue independence and private search context', async () => {
  const call = (...args: Parameters<typeof productRequest>) =>
    productRequest(...args) as Promise<Omit<Response, 'json'> & { json: () => Promise<ProductTestBody> }>;
  const collection = (
    await (await call('/lists', 'alice', 'POST', { name: 'Coffee notes', kind: 'collection' })).json()
  ).list;
  const created = (
    await (
      await call(`/lists/${collection.id}/items`, 'alice', 'POST', {
        title: 'Cold brew',
        decision: 'meh',
        note: 'Citrus finish',
      })
    ).json()
  ).item;
  const queued = (
    await (await call(`/items/${created.id}`, 'alice', 'PATCH', { revisitQueued: true })).json()
  ).item;
  expect(queued).toMatchObject({ decision: 'meh', revisitQueued: true });
  expect((await (await call(`/lists/${collection.id}`, 'alice')).json()).list.rankedIds).toEqual([]);
  expect((await call(`/items/${created.id}`, 'bob', 'PATCH', { revisitQueued: false })).status).toBe(404);
  const search = (await (await call('/search?q=Citrus', 'alice')).json()).results;
  expect(search.find((result: { id: string }) => result.id === created.id)?.detail).toContain(
    'Citrus finish',
  );
  expect((await (await call('/search?q=Citrus', 'bob')).json()).results).toEqual([]);
  const exported = await (await call('/export/records', 'alice')).json();
  expect(exported.items.find((item: { id: string }) => item.id === created.id)?.revisitQueued).toBe(true);
});

test('product migration preserves earlier visits without marking all history active', async () => {
  const response = await call('/export/records', 'migration');
  const value = (await response.json()) as ArchiveFile;
  expect(value.workoutSessions).toHaveLength(1);
  expect(value.workoutSessions[0]).toMatchObject({
    title: 'Earlier visit',
    status: 'finished',
    plannedExercises: ['Row'],
    skippedExercises: [],
  });
});

test('backup restores relationships and photos privately, and all-data deletion is owner scoped', async () => {
  const owner = 'portable';
  const collection = (
    (await (await call('/lists', owner, 'POST', { name: 'Archive cup', kind: 'collection' })).json()) as {
      list: ListDetail;
    }
  ).list;
  const item = (
    (await (
      await call(`/lists/${collection.id}/items`, owner, 'POST', {
        title: 'Coffee',
        decision: 'meh',
        revisitQueued: true,
        note: 'Keep this note',
      })
    ).json()) as { item: Item }
  ).item;
  await call(`/lists/${collection.id}/rank`, owner, 'PUT', { itemIds: [item.id], expectedRevision: 0 });
  await call(`/lists/${collection.id}/logs`, owner, 'POST', {
    itemId: item.id,
    happenedOn: '2026-10-10',
    note: 'Second cup',
  });
  const activity = await legacyList(owner);
  const workoutId = crypto.randomUUID();
  await platform.env.DB.prepare(
    "INSERT INTO workout_routines(id,list_id,owner_id,title,exercises,created_at,updated_at) VALUES(?,?,?,'A','[\"Row\"]',1,1)",
  )
    .bind(crypto.randomUUID(), activity.id, owner)
    .run();
  await platform.env.DB.prepare(
    "INSERT INTO workout_sessions(id,list_id,owner_id,title,happened_on,created_at,updated_at) VALUES(?,?,?,'Visit','2026-10-10',1,1)",
  )
    .bind(workoutId, activity.id, owner)
    .run();
  await platform.env.DB.prepare(
    "INSERT INTO logs(id,list_id,owner_id,title,happened_on,workout_id,exercise_sets,weight_unit,created_at,updated_at) VALUES(?,?,?,'Row','2026-10-10',?,?,'lb',1,1)",
  )
    .bind(crypto.randomUUID(), activity.id, owner, workoutId, JSON.stringify([{ reps: 8, weight: 40 }]))
    .run();
  const photo = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );
  expect(
    (await galleryUpload(owner, 'items', item.id, crypto.randomUUID(), 0, new Uint8Array(photo))).status,
  ).toBe(200);
  const backupResponse = await call('/export/backup', owner);
  expect(backupResponse.status).toBe(200);
  const backup = (await backupResponse.json()) as ArchiveFile;
  expect(backup.photosExcluded).toBe(false);
  expect(backup.photos[0].data).toBe(photo.toString('base64'));
  const key = crypto.randomUUID();
  const restore = (body = backup, user = 'recipient') =>
    app.request(
      'https://worth.test/api/import',
      {
        method: 'POST',
        headers: {
          Cookie: `preview_user=${user}`,
          Origin: 'https://worth.test',
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify(body),
      },
      platform.env,
      platform.ctx,
    );
  const first = await restore();
  expect(first.status).toBe(201);
  const result = (await first.json()) as { ids: string[] };
  expect(result.ids).toHaveLength(2);
  expect((await restore()).status).toBe(201);
  const restored = (await (await call('/export/records', 'recipient')).json()) as ArchiveFile;
  expect(restored.lists).toHaveLength(2);
  expect(restored.items[0].decision).toBe('meh');
  expect(restored.items[0].revisitQueued).toBe(true);
  expect(restored.items[0].note).toBe('Keep this note');
  expect(restored.lists.find((l) => l.kind === 'collection')?.rankedIds).toEqual([restored.items[0].id]);
  expect(restored.logs.find((g) => g.title === 'Row')?.workoutId).toBe(restored.workoutSessions[0].id);
  expect(restored.logs.find((g) => g.title === 'Row')?.exerciseSets).toEqual([{ reps: 8, weight: 40 }]);
  expect((restored.items[0] as (typeof restored.items)[number] & { hasPhoto: boolean }).hasPhoto).toBe(true);
  const restoredPhoto = await call(`/items/${restored.items[0].id}/photo`, 'recipient');
  expect(restoredPhoto.status).toBe(200);
  expect(new Uint8Array(await restoredPhoto.arrayBuffer())).toEqual(new Uint8Array(photo));
  expect(
    (await restore({ ...backup, items: [{ ...backup.items[0], listId: crypto.randomUUID() }] }, 'invalid'))
      .status,
  ).toBe(400);
  expect((await restore(backup, 'someone')).status).toBe(409);
  expect((await call('/data', 'recipient', 'DELETE')).status).toBe(400);
  const deleted = await app.request(
    'https://worth.test/api/data',
    {
      method: 'DELETE',
      headers: {
        Cookie: 'preview_user=recipient',
        Origin: 'https://worth.test',
        'X-Worth-Confirmation': 'delete-all-worth-data',
      },
    },
    platform.env,
    platform.ctx,
  );
  expect(deleted.status).toBe(204);
  expect(((await (await call('/lists', 'recipient')).json()) as { lists: ListSummary[] }).lists).toHaveLength(
    0,
  );
  expect(((await (await call('/lists', owner)).json()) as { lists: ListSummary[] }).lists).toHaveLength(1);
  expect(
    await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM item_photos WHERE owner_id = ?')
      .bind('recipient')
      .first('n'),
  ).toBe(0);
  expect(
    await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM capture_operations WHERE owner_id = ?')
      .bind('recipient')
      .first('n'),
  ).toBe(0);
});

test('batch retry keys are atomic and reject changed payloads', async () => {
  const owner = 'batches';
  const list = (
    (await (await call('/lists', owner, 'POST', { name: 'Batch', kind: 'collection' })).json()) as {
      list: ListDetail;
    }
  ).list;
  const key = crypto.randomUUID();
  const create = (titles = ['One', 'Two']) =>
    app.request(
      `https://worth.test/api/lists/${list.id}/items/batch`,
      {
        method: 'POST',
        headers: {
          Cookie: `preview_user=${owner}`,
          Origin: 'https://worth.test',
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ titles }),
      },
      platform.env,
      platform.ctx,
    );
  const [a, b] = await Promise.all([create(), create()]);
  expect(a.status).toBe(201);
  expect(b.status).toBe(201);
  expect(((await a.json()) as { items: Item[] }).items.map((i) => i.id)).toEqual(
    ((await b.json()) as { items: Item[] }).items.map((i) => i.id),
  );
  expect((await create(['Changed'])).status).toBe(409);
  expect(
    ((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items,
  ).toHaveLength(2);
});

test('authenticated write limits return retry information', async () => {
  const window = Math.floor(Date.now() / 60000);
  await platform.env.DB.prepare('INSERT INTO request_limits (owner_id,category,window,hits) VALUES (?,?,?,?)')
    .bind('limited', 'write', window, 120)
    .run();
  const r = await call('/lists', 'limited', 'POST', { name: 'No', kind: 'collection' });
  expect(r.status).toBe(429);
  expect(Number(r.headers.get('Retry-After'))).toBeGreaterThan(0);
  expect((await call('/lists', 'limited')).status).toBe(200);
});

test('restore validates photos before commit and batches a large archive without changing text', async () => {
  const listId = crypto.randomUUID();
  const file = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    photosExcluded: true,
    lists: [
      { id: listId, name: 'Restored', kind: 'collection', description: '', rankedIds: [], updatedAt: 1 },
    ],
    items: Array.from({ length: 400 }, (_, n) => ({
      id: crypto.randomUUID(),
      listId,
      title: `Item ${n}`,
      type: '',
      note: '  ' + 'n'.repeat(3990) + '\n',
      createdAt: 1,
      updatedAt: 1,
    })),
    logs: [],
  };
  const send = (body: unknown, user: string) =>
    app.request(
      'https://worth.test/api/import',
      {
        method: 'POST',
        headers: {
          Cookie: `preview_user=${user}`,
          Origin: 'https://worth.test',
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      },
      platform.env,
      platform.ctx,
    );
  const invalid = await send(
    {
      ...file,
      photosExcluded: false,
      photos: [
        {
          kind: 'item',
          id: file.items[0].id,
          contentType: 'image/png',
          data: Buffer.from('not a photo').toString('base64'),
        },
      ],
    },
    'invalidphoto',
  );
  expect(invalid.status).toBe(415);
  expect(
    ((await (await call('/lists', 'invalidphoto')).json()) as { lists: ListSummary[] }).lists,
  ).toHaveLength(0);
  const response = await send(file, 'largerestore');
  expect(response.status).toBe(201);
  const restored = (await (await call('/export/records', 'largerestore')).json()) as ArchiveFile;
  expect(restored.items).toHaveLength(400);
  expect(restored.items[0].note).toBe(file.items[0].note);
  expect(restored.lists).toHaveLength(1);
});

async function importReviewed(
  listId: string,
  owner: string,
  body: unknown,
  key = crypto.randomUUID(),
  env = platform.env,
) {
  return app.request(
    `https://worth.test/api/lists/${listId}/items/import`,
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    },
    env,
    platform.ctx,
  );
}
test('reviewed captures preserve private fields and ranks and bind retries to the exact payload', async () => {
  const owner = 'csvowner';
  const list = await archiveCollection(owner, 'Imported finds');
  const existing = await archiveItem(owner, list.id, 'Existing', { decision: 'favorite' });
  await call(`/lists/${list.id}/rank`, owner, 'PUT', {
    itemIds: [existing.id],
    expectedRevision: list.rankRevision,
  });
  const key = crypto.randomUUID();
  const body = {
    items: [
      {
        title: 'A "quoted" find',
        type: 'Drink',
        note: 'First\nSecond',
        decision: 'meh',
        wantToTry: true,
        context: { sourceUrl: 'https://example.test/a?private=keep' },
        startedOn: '2026-10-01',
      },
      { title: 'The ordinary one', decision: 'would_not_again' },
    ],
  };
  const response = await importReviewed(list.id, owner, body, key);
  expect(response.status).toBe(201);
  const saved = ((await response.json()) as { items: Item[] }).items;
  expect(saved[0]).toMatchObject({
    title: 'A "quoted" find',
    note: 'First\nSecond',
    decision: 'meh',
    wantToTry: true,
    context: { sourceUrl: 'https://example.test/a?private=keep' },
    startedOn: '2026-10-01',
  });
  const retry = await importReviewed(list.id, owner, body, key);
  expect(retry.status).toBe(201);
  expect(((await retry.json()) as { items: Item[] }).items.map((item) => item.id)).toEqual(
    saved.map((item) => item.id),
  );
  expect((await importReviewed(list.id, owner, { items: [{ title: 'Changed' }] }, key)).status).toBe(409);
  expect((await importReviewed(list.id, 'csvother', body)).status).toBe(404);
  expect(
    (
      await importReviewed(list.id, owner, {
        items: [{ title: 'Invalid', context: { sourceUrl: 'javascript:alert(1)' } }],
      })
    ).status,
  ).toBe(400);
  expect(
    ((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items,
  ).toHaveLength(3);
  expect(
    ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list.rankedIds,
  ).toEqual([existing.id]);
  await call(`/items/${saved[0].id}`, owner, 'DELETE');
  const changed = await importReviewed(list.id, owner, body, key);
  expect(changed.status).toBe(409);
  expect(await changed.json()).toMatchObject({ error: 'CAPTURE_RECORDS_CHANGED' });
});
test('one reviewed capture atomically supports 100 records and rejects a larger batch', async () => {
  const owner = 'csvlarge';
  const list = await archiveCollection(owner, 'Many finds');
  const body = { items: Array.from({ length: 100 }, (_, index) => ({ title: `Find ${index}` })) };
  const response = await importReviewed(list.id, owner, body);
  expect(response.status).toBe(201);
  const saved = ((await response.json()) as { items: Item[] }).items;
  expect(saved.map((item) => item.title)).toEqual(body.items.map((item) => item.title));
  expect(saved.every((item) => item.decision === null && !item.wantToTry && !item.revisitQueued)).toBe(true);
  expect((await importReviewed(list.id, owner, { items: [...body.items, { title: 'Excess' }] })).status).toBe(
    400,
  );
  const { id: activityId } = await legacyList(owner);
  expect((await importReviewed(activityId, owner, { items: [{ title: 'Wrong kind' }] })).status).toBe(400);
});
test('a collection trashed just before reviewed capture leaves no rows or retry receipt', async () => {
  const owner = 'csvrace';
  const list = await archiveCollection(owner, 'Concurrent deletion');
  const key = crypto.randomUUID();
  const db = platform.env.DB;
  const racingDB = new Proxy(db, {
    get(target, property) {
      if (property === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          await db
            .prepare('UPDATE lists SET trashed_at = ? WHERE id = ? AND owner_id = ?')
            .bind(Date.now(), list.id, owner)
            .run();
          return db.batch(statements);
        };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  expect(
    (
      await importReviewed(list.id, owner, { items: [{ title: 'Never created' }] }, key, {
        ...platform.env,
        DB: racingDB,
      })
    ).status,
  ).toBe(409);
  expect(
    await platform.env.DB.prepare('SELECT id FROM items WHERE list_id = ?').bind(list.id).first(),
  ).toBeNull();
  expect(
    await platform.env.DB.prepare('SELECT id FROM capture_operations WHERE id = ?').bind(key).first(),
  ).toBeNull();
});

test('archived collections leave everyday views but keep records, search, links and reversible Trash', async () => {
  const owner = 'archivist';
  const { list } = (await (
    await call('/lists', owner, 'POST', { name: 'Tucked coffee', kind: 'collection' })
  ).json()) as { list: ListDetail };
  const { item } = (await (
    await call(`/lists/${list.id}/items`, owner, 'POST', { title: 'Tucked coffee', decision: 'favorite' })
  ).json()) as { item: Item };
  await call(`/lists/${list.id}/rank`, owner, 'PUT', { itemIds: [item.id], expectedRevision: 0 });
  await call(`/lists/${list.id}/logs`, owner, 'POST', {
    itemId: item.id,
    title: item.title,
    happenedOn: '2026-10-15',
  });
  const shared = (await (
    await call(`/lists/${list.id}/shares`, owner, 'POST', {
      limit: 'all',
    })
  ).json()) as { token: string };
  expect(shared.token).toBeTruthy();
  expect((await call(`/lists/${list.id}`, 'intruder', 'PATCH', { archived: true })).status).toBe(404);
  const archived = await call(`/lists/${list.id}`, owner, 'PATCH', { archived: true });
  expect(archived.status).toBe(200);
  expect(await archived.json()).toMatchObject({ list: { archived: true, rankedIds: [item.id] } });
  expect(await (await call('/lists', owner)).json()).toMatchObject({ lists: [] });
  expect(await (await call('/lists?archived=1', owner)).json()).toMatchObject({
    lists: [{ id: list.id, archived: true }],
  });
  expect(await (await call('/lists?archived=1', 'intruder')).json()).toMatchObject({ lists: [] });
  expect((await call('/lists?archived=maybe', owner)).status).toBe(400);
  expect(await (await call('/overview', owner)).json()).toMatchObject({
    lists: [],
    recent: [],
    ranked: [],
    favorites: [],
    notAgain: [],
  });
  expect(await (await call('/patterns', owner)).json()).toMatchObject({
    totalCollections: 1,
    totalRecords: 2,
    rankedItemCount: 1,
    favoriteCount: 1,
    revisitCount: 1,
  });
  const found = (await (await call('/search?q=Tucked', owner)).json()) as {
    results: { listArchived: boolean }[];
  };
  expect(found.results.length).toBeGreaterThanOrEqual(2);
  expect(found.results.every((r) => r.listArchived)).toBe(true);
  expect(await (await call(`/lists/${list.id}/items`, owner)).json()).toMatchObject({
    items: [{ id: item.id, decision: 'favorite' }],
  });
  expect((await call(`/public/${shared.token}`, null)).status).toBe(200);
  expect(await (await call('/trash', owner)).json()).toMatchObject({ entries: [] });
  await call(`/lists/${list.id}`, owner, 'DELETE');
  expect((await call(`/lists/${list.id}`, owner, 'PATCH', { archived: false })).status).toBe(404);
  expect(await (await call('/lists?archived=1', owner)).json()).toMatchObject({ lists: [] });
  await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'list', id: list.id }] });
  expect(await (await call(`/lists/${list.id}`, owner)).json()).toMatchObject({ list: { archived: true } });
  await call(`/lists/${list.id}`, owner, 'PATCH', { archived: false });
  expect(await (await call('/lists', owner)).json()).toMatchObject({
    lists: [{ id: list.id, archived: false }],
  });
  expect((await call(`/public/${shared.token}`, null)).status).toBe(404);
});

test('backups preserve archived collections and old backups default to current', async () => {
  const owner = 'archivebackup';
  const { list } = (await (
    await call('/lists', owner, 'POST', { name: 'Old cameras', kind: 'collection' })
  ).json()) as { list: ListDetail };
  const activity = await legacyList(owner);
  expect((await call(`/lists/${activity.id}`, owner, 'PATCH', { archived: true })).status).toBe(400);
  await call(`/lists/${list.id}`, owner, 'PATCH', { archived: true });
  const file = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(file.lists.find((l) => l.id === list.id)?.archived).toBe(true);
  const imported = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=archiverestored',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(file),
    },
    platform.env,
    platform.ctx,
  );
  expect(imported.status).toBe(201);
  const restored = (await (await call('/lists?archived=1', 'archiverestored')).json()) as {
    lists: ListSummary[];
  };
  expect(restored.lists).toHaveLength(1);
  expect(restored.lists[0]).toMatchObject({ archived: true, name: 'Old cameras' });
  expect(restored.lists[0].id).not.toBe(list.id);
  const legacy = {
    ...file,
    lists: file.lists.map((l) => Object.fromEntries(Object.entries(l).filter(([key]) => key !== 'archived'))),
  };
  expect(archiveFile.parse(legacy).lists.every((l) => !l.archived)).toBe(true);
  expect(
    archiveFile.safeParse({ ...file, lists: file.lists.map((l) => ({ ...l, archived: true })) }).success,
  ).toBe(false);
});

test('archive-only updates do not overwrite settings changed after the initial read', async () => {
  const owner = 'archiveconcurrent';
  const { list } = (await (
    await call('/lists', owner, 'POST', { name: 'Earlier name', kind: 'collection' })
  ).json()) as { list: ListDetail };
  const db = platform.env.DB;
  let intercepted = false;
  const wrapped = new Proxy(db, {
    get(target, key) {
      if (key === 'prepare')
        return (sql: string) => {
          if (!sql.startsWith('UPDATE lists SET archived')) return target.prepare(sql);
          const prepared = target.prepare(sql);
          return {
            bind: (...values: (string | number | null)[]) => ({
              run: async () => {
                intercepted = true;
                await target
                  .prepare('UPDATE lists SET name = ?, description = ?, artwork = ? WHERE id = ?')
                  .bind(
                    'Concurrent name',
                    'Kept description',
                    JSON.stringify({ object: 'camera', tone: 'sage' }),
                    list.id,
                  )
                  .run();
                return prepared.bind(...values).run();
              },
            }),
          };
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const response = await app.request(
    `https://worth.test/api/lists/${list.id}`,
    {
      method: 'PATCH',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ archived: true }),
    },
    { ...platform.env, DB: wrapped },
    platform.ctx,
  );
  expect(intercepted).toBe(true);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    list: {
      archived: true,
      name: 'Concurrent name',
      description: 'Kept description',
      artwork: { object: 'camera', tone: 'sage' },
    },
  });
});

test('private visit context stays separate from overall calls, guards revisions and survives backup restore', async () => {
  const owner = 'visitcontext';
  const { list } = (await (
    await call('/lists', owner, 'POST', { name: 'Cafes', kind: 'collection' })
  ).json()) as { list: ListDetail };
  const { item } = (await (
    await call(`/lists/${list.id}/items`, owner, 'POST', { title: 'The cafe', decision: 'favorite' })
  ).json()) as { item: Item };
  await call(`/lists/${list.id}/rank`, owner, 'PUT', { itemIds: [item.id], expectedRevision: 0 });
  const context = {
    location: 'Brooklyn corner',
    version: 'Winter menu',
    order: 'Pistachio latte\nLess ice',
    reaction: 'would_not_again',
  };
  const created = await call(`/lists/${list.id}/logs`, owner, 'POST', {
    itemId: item.id,
    happenedOn: '2026-10-16',
    context,
  });
  expect(created.status).toBe(201);
  const { log } = (await created.json()) as { log: Log };
  expect(log).toMatchObject({ context, revision: 0 });
  expect(
    (
      await call(`/logs/${log.id}`, 'intruder', 'PATCH', {
        context: { reaction: 'meh' },
        expectedRevision: 0,
      })
    ).status,
  ).toBe(404);
  const saved = await call(`/logs/${log.id}`, owner, 'PATCH', {
    note: 'A quieter table',
    expectedRevision: 0,
  });
  expect(await saved.json()).toMatchObject({ log: { context, note: 'A quieter table', revision: 1 } });
  expect(
    (
      await call(`/logs/${log.id}`, owner, 'PATCH', {
        context: { location: 'Stale location' },
        expectedRevision: 0,
      })
    ).status,
  ).toBe(409);
  expect(await (await call(`/lists/${list.id}/items`, owner)).json()).toMatchObject({
    items: [{ decision: 'favorite' }],
  });
  expect(await (await call(`/lists/${list.id}`, owner)).json()).toMatchObject({
    list: { rankedIds: [item.id], rankRevision: 1 },
  });
  const search = (await (await call('/search?q=Pistachio', owner)).json()) as {
    results: { id: string; detail: string }[];
  };
  expect(search.results.find((r) => r.id === log.id)?.detail).toContain('Pistachio latte');
  const shared = await (await call(`/lists/${list.id}/shares`, owner, 'POST', { limit: 'all' })).json();
  expect(JSON.stringify(shared)).not.toContain('Brooklyn');
  expect(JSON.stringify(shared)).not.toContain('Pistachio');
  const file = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(file.logs[0].context).toEqual(context);
  const restored = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=visitrestored',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(file),
    },
    platform.env,
    platform.ctx,
  );
  expect(restored.status).toBe(201);
  const copy = archiveFile.parse(await (await call('/export/records', 'visitrestored')).json());
  expect(copy.logs[0].context).toEqual(context);
  expect(copy.logs[0].id).not.toBe(log.id);
  expect(copy.logs[0].itemId).toBe(copy.items[0].id);
  expect((await call(`/logs/${log.id}`, owner, 'PATCH', { context: {}, expectedRevision: 1 })).status).toBe(
    200,
  );
  const cleared = (await (await call(`/lists/${list.id}/logs`, owner)).json()) as { logs: Log[] };
  expect(cleared.logs[0].context).toBeUndefined();
  const activity = await legacyList(owner);
  expect(
    (
      await call(`/lists/${activity.id}/logs`, owner, 'POST', {
        title: 'Walk',
        happenedOn: '2026-10-16',
        context,
      })
    ).status,
  ).toBe(400);
  const legacy = {
    ...file,
    logs: file.logs.map((g) => Object.fromEntries(Object.entries(g).filter(([key]) => key !== 'context'))),
  };
  expect(archiveFile.parse(legacy).logs[0].context).toEqual({
    location: '',
    version: '',
    order: '',
    reaction: null,
  });
});

test('visit context follows original records through merges, moves and Trash restoration', async () => {
  const owner = 'visitmoves';
  const createList = async (name: string) =>
    (
      (await (await call('/lists', owner, 'POST', { name, kind: 'collection' })).json()) as {
        list: ListDetail;
      }
    ).list;
  const source = await createList('Visits'),
    destination = await createList('Other visits');
  const createItem = async (title: string) =>
    ((await (await call(`/lists/${source.id}/items`, owner, 'POST', { title })).json()) as { item: Item })
      .item;
  const main = await createItem('Main'),
    original = await createItem('Original');
  const { log } = (await (
    await call(`/lists/${source.id}/logs`, owner, 'POST', {
      itemId: original.id,
      happenedOn: '2026-10-15',
      context: { location: 'Original location', reaction: 'meh' },
    })
  ).json()) as { log: Log };
  expect(
    (
      await archiveAction(source.id, owner, {
        action: 'merge',
        itemIds: [main.id, original.id],
        targetId: main.id,
      })
    ).status,
  ).toBe(200);
  expect(await (await call(`/lists/${source.id}/logs`, owner)).json()).toMatchObject({
    logs: [{ id: log.id, itemId: original.id, context: { location: 'Original location', reaction: 'meh' } }],
  });
  expect(
    (
      await archiveAction(source.id, owner, {
        action: 'move',
        itemIds: [main.id],
        destinationId: destination.id,
      })
    ).status,
  ).toBe(200);
  expect(await (await call(`/lists/${destination.id}/logs`, owner)).json()).toMatchObject({
    logs: [{ id: log.id, context: { location: 'Original location' } }],
  });
  await call(`/logs/${log.id}`, owner, 'DELETE');
  expect(await (await call(`/lists/${destination.id}/logs`, owner)).json()).toMatchObject({ logs: [] });
  await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'log', id: log.id }] });
  expect(await (await call(`/lists/${destination.id}/logs`, owner)).json()).toMatchObject({
    logs: [{ id: log.id, context: { reaction: 'meh' } }],
  });
});

test('a visit update refuses a parent trashed between its read and write', async () => {
  const owner = 'visitrace';
  const { list } = (await (
    await call('/lists', owner, 'POST', { name: 'Race', kind: 'collection' })
  ).json()) as { list: ListDetail };
  const { item } = (await (
    await call(`/lists/${list.id}/items`, owner, 'POST', { title: 'Record' })
  ).json()) as { item: Item };
  const { log } = (await (
    await call(`/lists/${list.id}/logs`, owner, 'POST', { itemId: item.id, happenedOn: '2026-10-16' })
  ).json()) as { log: Log };
  const db = platform.env.DB;
  let raced = false;
  const wrapped = new Proxy(db, {
    get(target, key) {
      if (key === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          raced = true;
          await target
            .prepare('UPDATE lists SET trashed_at = ? WHERE id = ?')
            .bind(Date.now(), list.id)
            .run();
          return target.batch(statements);
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const response = await app.request(
    `https://worth.test/api/logs/${log.id}`,
    {
      method: 'PATCH',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ note: 'Must not save', expectedRevision: 0 }),
    },
    { ...platform.env, DB: wrapped },
    platform.ctx,
  );
  expect(raced).toBe(true);
  expect(response.status).toBe(409);
  expect(await db.prepare('SELECT note, revision FROM logs WHERE id = ?').bind(log.id).first()).toEqual({
    note: '',
    revision: 0,
  });
});

function templateInput(name = 'Tasting setup') {
  return {
    id: crypto.randomUUID(),
    name,
    collectionName: 'Coffee',
    description: 'Small cups',
    artwork: { object: 'cup', tone: 'sage' },
    detailFields: ['Roaster', 'Origin'],
  };
}
async function restoreWithTemplates(owner: string, file: unknown, key = crypto.randomUUID()) {
  return app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(file),
    },
    platform.env,
    platform.ctx,
  );
}

test('templates are private, scoped to their owner and safe to retry without resurrecting removals', async () => {
  const owner = 'templateowner',
    template = templateInput();
  expect((await call('/templates', null)).status).toBe(401);
  expect((await call('/templates', owner, 'POST', template, 'https://foreign.test')).status).toBe(403);
  expect((await call('/templates', owner, 'POST', { ...template, records: [] })).status).toBe(400);
  const writes = await Promise.all([
    call('/templates', owner, 'POST', template),
    call('/templates', owner, 'POST', template),
  ]);
  expect(writes.map((response) => response.status).sort()).toEqual([200, 201]);
  expect(await (await call('/templates', owner)).json()).toEqual({ templates: [template] });
  expect(await (await call('/templates', 'othertemplateowner')).json()).toEqual({ templates: [] });
  expect((await call('/templates', owner, 'POST', { ...template, name: 'Changed payload' })).status).toBe(
    409,
  );
  await call(`/templates/${template.id}`, 'othertemplateowner', 'DELETE');
  expect(
    ((await (await call('/templates', owner)).json()) as { templates: unknown[] }).templates,
  ).toHaveLength(1);
  expect((await call('/templates', 'othertemplateowner', 'POST', template)).status).toBe(201);
  await call(`/templates/${template.id}`, owner, 'DELETE');
  expect((await call('/templates', owner, 'POST', template)).status).toBe(409);
  expect(await (await call('/templates', owner)).json()).toEqual({ templates: [] });
});

test('concurrent template retries converge and imported IDs without receipts stay reserved', async () => {
  const owner = 'templateretries';
  const imported = templateInput('Restored');
  await platform.env.DB.prepare(
    'INSERT INTO collection_template_sets (owner_id, templates_json) VALUES (?, ?)',
  )
    .bind(owner, JSON.stringify([imported]))
    .run();
  expect((await call('/templates', owner, 'POST', imported)).status).toBe(409);
  const template = templateInput('New');
  const writes = await Promise.all(
    Array.from({ length: 6 }, () => call('/templates', owner, 'POST', template)),
  );
  expect(writes.map((response) => response.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
  expect(await (await call('/templates', owner)).json()).toEqual({ templates: [imported, template] });
});

test('collection fields stay optional, revision guarded and preserved in templates and backups', async () => {
  const owner = 'fieldowner';
  const response = await call('/lists', owner, 'POST', {
    name: 'Coffee setup',
    kind: 'collection',
    detailFields: ['Roaster', 'Origin'],
  });
  expect(response.status).toBe(201);
  const list = ((await response.json()) as { list: ListDetail }).list;
  const item = await archiveItem(owner, list.id, 'Name only');
  expect(item.context?.fields ?? []).toEqual([]);
  const saved = (await (await call(`/lists/${list.id}/workspace`, owner)).json()) as {
    workspace: { rankings: []; views: []; detailFields: string[] };
    revision: number;
  };
  expect(saved.workspace.detailFields).toEqual(['Roaster', 'Origin']);
  expect((await call(`/lists/${list.id}/workspace`, 'fieldstranger')).status).toBe(404);
  expect(
    (
      await call(`/lists/${list.id}/workspace`, owner, 'PUT', {
        workspace: { ...saved.workspace, detailFields: ['Origin', ' Ｏｒｉｇｉｎ '] },
        expectedRevision: 0,
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await call(`/lists/${list.id}/workspace`, owner, 'PUT', {
        workspace: { ...saved.workspace, detailFields: ['Origin'] },
        expectedRevision: 0,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await call(`/lists/${list.id}/workspace`, owner, 'PUT', {
        workspace: saved.workspace,
        expectedRevision: 0,
      })
    ).status,
  ).toBe(409);
  expect(
    (await call('/lists', owner, 'POST', { name: 'Activity', kind: 'activity', detailFields: ['Field'] }))
      .status,
  ).toBe(400);
  const template = templateInput();
  await call('/templates', owner, 'POST', template);
  const backup = (await (await call('/export/records', owner)).json()) as ArchiveFile;
  expect(backup.collectionTemplates).toEqual([template]);
  expect(backup.lists[0].workspace.detailFields).toEqual(['Origin']);
  const key = crypto.randomUUID();
  expect((await restoreWithTemplates('fieldrestore', backup, key)).status).toBe(201);
  expect((await restoreWithTemplates('fieldrestore', backup, key)).status).toBe(201);
  const restored = (await (await call('/export/records', 'fieldrestore')).json()) as ArchiveFile;
  expect(restored.collectionTemplates).toHaveLength(1);
  expect(restored.collectionTemplates[0]).toEqual({ ...template, id: expect.any(String) });
  expect(restored.collectionTemplates[0].id).not.toBe(template.id);
  expect(restored.lists[0].workspace.detailFields).toEqual(['Origin']);
  const invalid = structuredClone(backup);
  invalid.lists[0].kind = 'activity';
  invalid.items = [];
  invalid.lists[0].rankedIds = [];
  expect((await restoreWithTemplates('fieldbadrestore', invalid)).status).toBe(400);
});

test('template capacity is atomic under concurrent saves and rolls back the entire restore', async () => {
  const owner = 'templatecapacity';
  const seeded = Array.from({ length: 49 }, (_, index) => templateInput(`Setup ${index}`));
  await platform.env.DB.prepare(
    'INSERT INTO collection_template_sets (owner_id, templates_json) VALUES (?, ?)',
  )
    .bind(owner, JSON.stringify(seeded))
    .run();
  const a = templateInput('Last spot A'),
    b = templateInput('Last spot B');
  const responses = await Promise.all([
    call('/templates', owner, 'POST', a),
    call('/templates', owner, 'POST', b),
  ]);
  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  const rejected = responses[0].status === 409 ? a : b;
  expect(await (responses[0].status === 409 ? responses[0] : responses[1]).json()).toMatchObject({
    error: 'TEMPLATE_LIMIT',
  });
  const source = await archiveCollection('templatebackupsource', 'Preserved source');
  await call('/templates', 'templatebackupsource', 'POST', templateInput('From backup'));
  const backup = await (await call('/export/records', 'templatebackupsource')).json();
  const key = crypto.randomUUID();
  const failed = await restoreWithTemplates(owner, backup, key);
  expect(failed.status).toBe(409);
  expect(await failed.json()).toMatchObject({ error: 'TEMPLATE_LIMIT' });
  expect(
    (
      await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM lists WHERE owner_id = ?')
        .bind(owner)
        .first<{ n: number }>()
    )?.n,
  ).toBe(0);
  expect(
    await platform.env.DB.prepare('SELECT id FROM capture_operations WHERE id = ?').bind(key).first(),
  ).toBeNull();
  expect(
    await platform.env.DB.prepare('SELECT id FROM collection_template_receipts WHERE owner_id = ? AND id = ?')
      .bind(owner, rejected.id)
      .first(),
  ).toBeNull();
  const current = (await (await call('/templates', owner)).json()) as { templates: { id: string }[] };
  expect(current.templates).toHaveLength(50);
  await call(`/templates/${current.templates[0].id}`, owner, 'DELETE');
  expect((await restoreWithTemplates(owner, backup, key)).status).toBe(201);
  const restored = (await (await call('/export/records', owner)).json()) as ArchiveFile;
  expect(restored.collectionTemplates).toHaveLength(50);
  expect(restored.lists[0].name).toBe(source.name);
});

test('template-only restore works and all-data deletion clears templates and their retry receipts', async () => {
  const owner = 'onlytemplates';
  const template = templateInput();
  const file = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    photosExcluded: true,
    lists: [],
    items: [],
    logs: [],
    collectionTemplates: [template],
  };
  const restored = await restoreWithTemplates(owner, file);
  expect(restored.status).toBe(201);
  expect(await restored.json()).toEqual({ ids: [] });
  await call('/templates', owner, 'POST', templateInput('Direct save'));
  const removed = await app.request(
    'https://worth.test/api/data',
    {
      method: 'DELETE',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'X-Worth-Confirmation': 'delete-all-worth-data',
      },
    },
    platform.env,
    platform.ctx,
  );
  expect(removed.status).toBe(204);
  expect(await (await call('/templates', owner)).json()).toEqual({ templates: [] });
  expect(
    (
      await platform.env.DB.prepare(
        'SELECT COUNT(*) AS n FROM collection_template_receipts WHERE owner_id = ?',
      )
        .bind(owner)
        .first<{ n: number }>()
    )?.n,
  ).toBe(0);
});

test('an account-bound stale tab cannot read or write into a newly signed-in account', async () => {
  const stale = (method: string, path: string, body?: unknown) =>
    app.request(
      `https://worth.test/api${path}`,
      {
        method,
        headers: {
          Cookie: 'preview_user=newaccount',
          Origin: 'https://worth.test',
          'Content-Type': 'application/json',
          'X-Worth-Account': 'previousaccount',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
      platform.env,
      platform.ctx,
    );
  for (const response of [
    await stale('GET', '/lists'),
    await stale('POST', '/lists', { name: 'Must not save', kind: 'collection' }),
    await stale('DELETE', '/data'),
  ]) {
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: 'ACCOUNT_CHANGED' });
  }
  expect(
    (
      await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM lists WHERE owner_id = ?')
        .bind('newaccount')
        .first<{ n: number }>()
    )?.n,
  ).toBe(0);
  const metadata = await stale('GET', '/me');
  expect(metadata.status).toBe(200);
  expect(await metadata.json()).toMatchObject({ user: { id: 'newaccount' } });
});

async function inboxRequest(
  owner: string,
  path: string,
  body: unknown,
  key = crypto.randomUUID(),
  env = platform.env,
) {
  return app.request(
    `https://worth.test/api${path}`,
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    },
    env,
    platform.ctx,
  );
}
async function inboxFind(owner: string, title: string, extra = {}) {
  const response = await inboxRequest(owner, '/inbox', { item: { title, ...extra } });
  expect(response.status).toBe(201);
  return ((await response.json()) as { entry: InboxEntry }).entry;
}

test('Inbox capture is private, idempotent and revision guarded, with searchable context', async () => {
  const owner = 'inboxowner',
    key = crypto.randomUUID();
  const input = {
    item: {
      title: 'Pistachio Inbox',
      note: 'Private unfiled note',
      context: { sourceUrl: 'https://example.test/find', recommendedBy: 'Mina' },
      wantToTry: true,
    },
  };
  expect((await call('/inbox', null)).status).toBe(401);
  expect((await call('/inbox', owner, 'POST', input, 'https://foreign.test')).status).toBe(403);
  const responses = await Promise.all([
    inboxRequest(owner, '/inbox', input, key),
    inboxRequest(owner, '/inbox', input, key),
  ]);
  expect(responses.map((response) => response.status)).toEqual([201, 201]);
  const entry = ((await responses[0].json()) as { entry: InboxEntry }).entry;
  expect(((await (await call('/inbox', owner)).json()) as { entries: InboxEntry[] }).entries).toHaveLength(1);
  expect(entry.decision).toBeNull();
  expect(entry.wantToTry).toBe(true);
  expect((await call(`/inbox/${entry.id}`, 'inboxstranger')).status).toBe(404);
  expect(await (await call('/inbox', 'inboxstranger')).json()).toEqual({ entries: [] });
  expect((await inboxRequest(owner, '/inbox', { item: { title: 'Different body' } }, key)).status).toBe(409);
  const search = (await (await call('/search?q=Mina', owner)).json()) as {
    results: { id: string; kind: string }[];
  };
  expect(search.results).toContainEqual(expect.objectContaining({ id: entry.id, kind: 'inbox' }));
  const item = { ...itemInput.parse(entry), note: 'Saved new note' };
  expect((await call(`/inbox/${entry.id}`, owner, 'PUT', { item, expectedRevision: 0 })).status).toBe(200);
  expect((await call(`/inbox/${entry.id}`, owner, 'PUT', { item, expectedRevision: 0 })).status).toBe(200);
  expect(
    (
      await call(`/inbox/${entry.id}`, owner, 'PUT', {
        item: { ...item, note: 'Stale note' },
        expectedRevision: 0,
      })
    ).status,
  ).toBe(409);
});

test('Inbox filing preserves saved context and calls, stays unranked and recovers the same receipt', async () => {
  const owner = 'inboxfiler';
  const target = await archiveCollection(owner, 'Filed drinks');
  const foreign = await archiveCollection('inboxforeign', 'Other collection');
  const entry = await inboxFind(owner, 'A found book', {
    decision: 'meh',
    wantToTry: true,
    note: 'PRIVATE',
    context: { sourceUrl: 'https://example.test/book', fields: [{ name: 'Edition', value: 'Second' }] },
  });
  const body = { targetListId: target.id, expectedRevision: entry.revision },
    key = crypto.randomUUID();
  expect(
    (await inboxRequest(owner, `/inbox/${entry.id}/file`, { ...body, targetListId: foreign.id })).status,
  ).toBe(404);
  expect(
    (await inboxRequest(owner, `/inbox/${entry.id}/file`, { ...body, expectedRevision: 42 })).status,
  ).toBe(409);
  const responses = await Promise.all([
    inboxRequest(owner, `/inbox/${entry.id}/file`, body, key),
    inboxRequest(owner, `/inbox/${entry.id}/file`, body, key),
  ]);
  expect(responses.map((response) => response.status)).toEqual([201, 201]);
  const item = ((await responses[0].json()) as { item: Item }).item;
  expect(item).toMatchObject({
    title: entry.title,
    decision: 'meh',
    wantToTry: true,
    note: 'PRIVATE',
    context: entry.context,
    createdAt: entry.createdAt,
  });
  expect(
    ((await (await call(`/lists/${target.id}`, owner)).json()) as { list: ListDetail }).list.rankedIds,
  ).toEqual([]);
  expect(
    ((await (await call(`/lists/${target.id}/items`, owner)).json()) as { items: Item[] }).items,
  ).toHaveLength(1);
  expect((await call(`/inbox/${entry.id}`, owner)).status).toBe(404);
  expect(
    (await inboxRequest(owner, `/inbox/${entry.id}/file`, { ...body, expectedRevision: 2 }, key)).status,
  ).toBe(409);
  await call(`/items/${item.id}`, owner, 'DELETE');
  expect((await inboxRequest(owner, `/inbox/${entry.id}/file`, body, key)).status).toBe(409);
  expect((await call('/inbox', owner)).status).toBe(200);
});

test('filing replays a matching receipt when a concurrent request removes the source before it is read', async () => {
  const owner = 'filingoverlap';
  const target = await archiveCollection(owner, 'Books');
  const entry = await inboxFind(owner, 'Only one copy');
  const path = `/inbox/${entry.id}/file`;
  const body = { targetListId: target.id, expectedRevision: entry.revision };
  const key = crypto.randomUUID();
  const db = platform.env.DB;
  let winner: Response | undefined;
  // Force the other request to finish between the receipt lookup and the source query.
  const delayed = new Proxy(db, {
    get(original, property) {
      if (property === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          winner ??= await inboxRequest(owner, path, body, key);
          return db.batch(statements);
        };
      const value = Reflect.get(original, property);
      return typeof value === 'function' ? value.bind(original) : value;
    },
  });
  const retry = await inboxRequest(owner, path, body, key, { ...platform.env, DB: delayed });
  expect(winner?.status).toBe(201);
  expect(retry.status).toBe(201);
  expect(await retry.json()).toEqual(await winner?.json());
  expect((await inboxRequest(owner, path, body)).status).toBe(404);
});

test('a trashed filing destination rolls back the Inbox source, item and receipt together', async () => {
  const owner = 'inboxrace',
    target = await archiveCollection(owner, 'Changing destination');
  const entry = await inboxFind(owner, 'Never lose this');
  const db = platform.env.DB,
    key = crypto.randomUUID();
  const wrapped = new Proxy(db, {
    get(original, property) {
      if (property === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          await db
            .prepare('UPDATE lists SET trashed_at = ? WHERE id = ? AND owner_id = ?')
            .bind(Date.now(), target.id, owner)
            .run();
          return db.batch(statements);
        };
      const value = Reflect.get(original, property);
      return typeof value === 'function' ? value.bind(original) : value;
    },
  });
  const response = await inboxRequest(
    owner,
    `/inbox/${entry.id}/file`,
    { targetListId: target.id, expectedRevision: entry.revision },
    key,
    { ...platform.env, DB: wrapped },
  );
  expect(response.status).toBe(409);
  expect((await call(`/inbox/${entry.id}`, owner)).status).toBe(200);
  expect(await db.prepare('SELECT id FROM items WHERE list_id = ?').bind(target.id).first()).toBeNull();
  expect(await db.prepare('SELECT id FROM inbox_operations WHERE id = ?').bind(key).first()).toBeNull();
});

test('Inbox Trash restores unfiled finds, expires after thirty days and never replays a removed creation', async () => {
  const owner = 'inboxtrash',
    key = crypto.randomUUID(),
    input = { item: { title: 'Keep recoverable' } };
  const response = await inboxRequest(owner, '/inbox', input, key);
  const entry = ((await response.json()) as { entry: InboxEntry }).entry;
  expect((await call(`/inbox/${entry.id}`, owner, 'DELETE')).status).toBe(204);
  expect(await (await call('/inbox', owner)).json()).toEqual({ entries: [] });
  const trash = (await (await call('/trash', owner)).json()) as {
    entries: { id: string; kind: string; listName: string }[];
  };
  expect(trash.entries).toContainEqual(
    expect.objectContaining({ id: entry.id, kind: 'inbox', listName: 'Inbox' }),
  );
  expect((await inboxRequest(owner, '/inbox', input, key)).status).toBe(409);
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'inbox', id: entry.id }] })).status,
  ).toBe(200);
  expect((await call(`/inbox/${entry.id}`, owner)).status).toBe(200);
  await call(`/inbox/${entry.id}`, owner, 'DELETE');
  await platform.env.DB.prepare('UPDATE inbox_entries SET trashed_at = ? WHERE id = ?')
    .bind(Date.now() - 31 * 86400000, entry.id)
    .run();
  await call('/trash', owner);
  expect(
    await platform.env.DB.prepare('SELECT id FROM inbox_entries WHERE id = ?').bind(entry.id).first(),
  ).toBeNull();
  expect((await inboxRequest(owner, '/inbox', input, key)).status).toBe(409);
});

test('Inbox backups restore new private entries and exports never lose a find during filing', async () => {
  const owner = 'inboxbackup',
    entry = await inboxFind(owner, 'Atomic souvenir', {
      context: { recommendedBy: 'Mina', location: 'Brooklyn' },
    });
  const target = await archiveCollection(owner, 'Collection');
  const [filed, exporting] = await Promise.all([
    inboxRequest(owner, `/inbox/${entry.id}/file`, {
      targetListId: target.id,
      expectedRevision: entry.revision,
    }),
    call('/export/records', owner),
  ]);
  expect(filed.status).toBe(201);
  const snapshot = (await exporting.json()) as ArchiveFile;
  expect(
    snapshot.inbox.filter((find) => find.title === entry.title).length +
      snapshot.items.filter((item) => item.title === entry.title).length,
  ).toBe(1);
  const unfiled = await inboxFind(owner, 'Still unfiled', { note: 'Private text', wantToTry: true });
  const backup = (await (await call('/export/backup', owner)).json()) as ArchiveFile;
  expect(backup.inbox).toContainEqual(unfiled);
  const key = crypto.randomUUID();
  expect((await restoreWithTemplates('inboxrestored', backup, key)).status).toBe(201);
  expect((await restoreWithTemplates('inboxrestored', backup, key)).status).toBe(201);
  const restored = (await (await call('/inbox', 'inboxrestored')).json()) as { entries: InboxEntry[] };
  expect(restored.entries).toHaveLength(1);
  expect(restored.entries[0].id).not.toBe(unfiled.id);
  expect(restored.entries[0]).toMatchObject({
    title: unfiled.title,
    note: 'Private text',
    wantToTry: true,
    revision: 0,
  });
  const sourceOnly = {
    ...backup,
    lists: [],
    items: [],
    logs: [],
    workoutSessions: [],
    workoutRoutines: [],
    photos: [],
  };
  expect((await restoreWithTemplates('inboxonlyrestore', sourceOnly)).status).toBe(201);
  expect(
    ((await (await call('/inbox', 'inboxonlyrestore')).json()) as { entries: InboxEntry[] }).entries,
  ).toHaveLength(1);
});

test('Inbox capacity is atomic and a full destination rolls back every restored record and receipt', async () => {
  const owner = 'inboxcapacity',
    db = platform.env.DB;
  const item = itemInput.parse({ title: 'Seeded find' });
  const ids = Array.from({ length: 499 }, () => crypto.randomUUID());
  await db
    .prepare(
      'INSERT INTO inbox_entries (id, owner_id, payload_json, created_at, updated_at) SELECT value, ?, ?, 1, 1 FROM json_each(?)',
    )
    .bind(owner, JSON.stringify(item), JSON.stringify(ids))
    .run();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  const results = await Promise.all([
    inboxRequest(owner, '/inbox', { item: { title: 'Last spot A' } }, a),
    inboxRequest(owner, '/inbox', { item: { title: 'Last spot B' } }, b),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
  const rejected = results[0].status === 409 ? a : b;
  expect(await db.prepare('SELECT id FROM inbox_operations WHERE id = ?').bind(rejected).first()).toBeNull();
  const source = await archiveCollection('inboxquotasource', 'Do not partially restore');
  await inboxFind('inboxquotasource', 'Extra Inbox record');
  const backup = await (await call('/export/records', 'inboxquotasource')).json();
  const key = crypto.randomUUID();
  expect((await restoreWithTemplates(owner, backup, key)).status).toBe(409);
  expect(await db.prepare('SELECT id FROM lists WHERE owner_id = ?').bind(owner).first()).toBeNull();
  expect(await db.prepare('SELECT id FROM capture_operations WHERE id = ?').bind(key).first()).toBeNull();
  await call(`/inbox/${ids[0]}`, owner, 'DELETE');
  expect((await restoreWithTemplates(owner, backup, key)).status).toBe(201);
  expect(((await (await call('/lists', owner)).json()) as { lists: ListDetail[] }).lists[0].name).toBe(
    source.name,
  );
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'inbox', id: ids[0] }] })).status,
  ).toBe(409);
});

test('all-data deletion clears Inbox records, Trash and Inbox retry receipts', async () => {
  const owner = 'inboxdelete';
  const entry = await inboxFind(owner, 'Remove this too');
  await call(`/inbox/${entry.id}`, owner, 'DELETE');
  const response = await app.request(
    'https://worth.test/api/data',
    {
      method: 'DELETE',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'X-Worth-Confirmation': 'delete-all-worth-data',
      },
    },
    platform.env,
    platform.ctx,
  );
  expect(response.status).toBe(204);
  expect(
    await platform.env.DB.prepare('SELECT id FROM inbox_entries WHERE owner_id = ?').bind(owner).first(),
  ).toBeNull();
  expect(
    await platform.env.DB.prepare('SELECT id FROM inbox_operations WHERE owner_id = ?').bind(owner).first(),
  ).toBeNull();
});

test('retrospectives preserve local saved-day bounds, explicit log dates, scope and owner boundaries', async () => {
  const owner = 'retroowner',
    list = await archiveCollection(owner, 'Current pages'),
    archived = await archiveCollection(owner, 'Earlier pages'),
    foreign = await archiveCollection('retroforeign', 'Foreign pages');
  const gym = await legacyList(owner);
  await platform.env.DB.prepare('UPDATE lists SET archived = 1 WHERE id = ?').bind(archived.id).run();
  const ids = Array.from({ length: 7 }, () => crypto.randomUUID());
  const add = (
    id: string,
    listId: string,
    who: string,
    title: string,
    date: string,
    trashed: number | null = null,
  ) =>
    platform.env.DB.prepare(
      'INSERT INTO items (id, list_id, owner_id, title, note, created_at, updated_at, trashed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, listId, who, title, 'PRIVATE retrospective note', Date.parse(date), Date.parse(date), trashed);
  const log = (id: string, listId: string, who: string, itemId: string | null, day: string) =>
    platform.env.DB.prepare(
      'INSERT INTO logs (id, list_id, owner_id, item_id, title, happened_on, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(
      id,
      listId,
      who,
      itemId,
      'An actual log',
      day,
      'PRIVATE dated note',
      Date.parse('2026-11-02T12:00:00Z'),
      Date.parse('2026-11-02T12:00:00Z'),
    );
  const inboxId = crypto.randomUUID(),
    payload = itemInput.parse({ title: 'An unfiled find' });
  await platform.env.DB.batch([
    add(ids[0], list.id, owner, 'First local day', '2026-10-01T04:00:00Z'),
    add(ids[1], list.id, owner, 'Last local minute', '2026-11-01T03:59:59Z'),
    add(ids[2], list.id, owner, 'Before local period', '2026-10-01T03:59:59Z'),
    add(ids[3], list.id, owner, 'After local period', '2026-11-01T04:00:00Z'),
    add(ids[4], archived.id, owner, 'Archived find', '2026-10-15T12:00:00Z'),
    add(ids[5], list.id, owner, 'Trashed find', '2026-10-15T12:00:00Z', 1),
    add(ids[6], foreign.id, 'retroforeign', 'Foreign find', '2026-10-15T12:00:00Z'),
    log(crypto.randomUUID(), list.id, owner, ids[0], '2026-10-20'),
    log(crypto.randomUUID(), gym.id, owner, null, '2026-10-10'),
    log(crypto.randomUUID(), gym.id, owner, null, '2026-09-30'),
    log(crypto.randomUUID(), archived.id, owner, ids[4], '2026-10-20'),
    log(crypto.randomUUID(), list.id, owner, ids[5], '2026-10-20'),
    log(crypto.randomUUID(), foreign.id, 'retroforeign', ids[6], '2026-10-20'),
    platform.env.DB.prepare(
      'INSERT INTO inbox_entries (id, owner_id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).bind(
      inboxId,
      owner,
      JSON.stringify(payload),
      Date.parse('2026-10-14T12:00:00Z'),
      Date.parse('2026-10-14T12:00:00Z'),
    ),
  ]);
  const query = '/retrospective?from=2026-10-01&to=2026-10-31&startOffset=240&endOffset=240&archived=0';
  const reply = await call(query, owner);
  expect(reply.status).toBe(200);
  expect(reply.headers.get('cache-control')).toContain('no-store');
  const data = (await reply.json()) as import('../src/shared/retrospective').Retrospective;
  expect(data.counts).toEqual({ kept: 3, revisits: 1, activity: 0 });
  expect(data.kept.map((record) => record.title)).toEqual([
    'Last local minute',
    'An unfiled find',
    'First local day',
  ]);
  expect(JSON.stringify(data)).not.toMatch(
    /Foreign find|Trashed find|Archived find|Before local period|After local period/,
  );
  expect(data.logs).toHaveLength(1);
  expect(data.logs.find((record) => record.kind === 'visit')).toMatchObject({
    title: 'First local day',
    happenedOn: '2026-10-20',
    note: 'PRIVATE dated note',
  });
  const all = (await (await call(query.replace('archived=0', 'archived=1'), owner)).json()) as typeof data;
  expect(all.counts).toEqual({ kept: 4, revisits: 2, activity: 0 });
  const scoped = (await (await call(query + `&list=${list.id}`, owner)).json()) as typeof data;
  expect(scoped.counts).toEqual({ kept: 2, revisits: 1, activity: 0 });
  expect((await call(query + `&list=${foreign.id}`, owner)).status).toBe(404);
  expect((await call(query + `&list=${archived.id}`, owner)).status).toBe(400);
  expect((await call(query, null)).status).toBe(401);
  expect((await call(query.replace('2026-10-01', '2026-02-30'), owner)).status).toBe(400);
  expect(
    (
      await app.request(
        `https://worth.test/api${query}`,
        { headers: { Cookie: `preview_user=${owner}`, 'X-Worth-Account': 'retroforeign' } },
        platform.env,
        platform.ctx,
      )
    ).status,
  ).toBe(409);
  const entry = ((await (await call(`/items/${ids[0]}`, owner)).json()) as { item: Item }).item;
  expect(entry.decision).toBeNull();
  expect(entry.note).toBe('PRIVATE retrospective note');
  const filed = await app.request(
    `https://worth.test/api/inbox/${inboxId}/file`,
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({ targetListId: list.id, expectedRevision: 0 }),
    },
    platform.env,
    platform.ctx,
  );
  expect(filed.status).toBe(201);
  const afterFile = (await (await call(query, owner)).json()) as typeof data;
  expect(afterFile.counts.kept).toBe(3);
  expect(afterFile.kept.find((record) => record.title === 'An unfiled find')).toMatchObject({
    kind: 'item',
    listId: list.id,
    createdAt: Date.parse('2026-10-14T12:00:00Z'),
  });
});

test('retrospective counts remain complete while record groups have explicit display bounds', async () => {
  const owner = 'retrolimit',
    list = await archiveCollection(owner, 'Many pages');
  await platform.env.DB.batch(
    Array.from({ length: 55 }, (_, index) =>
      platform.env.DB.prepare(
        'INSERT INTO items (id, list_id, owner_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        crypto.randomUUID(),
        list.id,
        owner,
        `Find ${index}`,
        Date.parse('2026-10-15T12:00:00Z') + index,
        Date.parse('2026-10-15T12:00:00Z') + index,
      ),
    ),
  );
  const reply = await call(
    '/retrospective?from=2026-10-01&to=2026-10-31&startOffset=0&endOffset=0&archived=0',
    owner,
  );
  expect(reply.status).toBe(200);
  const data = (await reply.json()) as import('../src/shared/retrospective').Retrospective;
  expect(data.counts).toEqual({ kept: 55, revisits: 0, activity: 0 });
  expect(data.kept).toHaveLength(50);
  expect(data.kept[0].title).toBe('Find 54');
  expect(data.kept[49].title).toBe('Find 5');
});

test('taste history records future changes atomically, preserves gaps, and follows opinions through moves', async () => {
  const owner = 'historyowner';
  const list = await archiveCollection(owner, 'Taste');
  const other = await archiveCollection(owner, 'Elsewhere');
  const item = await archiveItem(owner, list.id, 'First', { decision: 'meh' });
  const second = await archiveItem(owner, list.id, 'Second');
  const history = async (listId = list.id) =>
    (await (
      await call(`/lists/${listId}/history`, owner)
    ).json()) as import('../src/shared/taste-history').HistoryPage;
  expect((await history()).events).toEqual([]); // no invented initial change
  expect(
    (
      await call(`/lists/${list.id}/rank`, owner, 'PUT', {
        itemIds: [item.id, second.id],
        expectedRevision: 0,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await call(`/lists/${list.id}/rank`, owner, 'PUT', {
        itemIds: [item.id, second.id],
        expectedRevision: 1,
      })
    ).status,
  ).toBe(200);
  expect((await history()).events).toHaveLength(1); // identical order is not a new taste change
  const changed = await call(`/items/${item.id}`, owner, 'PATCH', { decision: 'favorite' });
  expect(changed.status).toBe(200);
  await call(`/items/${item.id}`, owner, 'PATCH', { decision: null });
  await call(`/items/${item.id}`, owner, 'PATCH', { note: 'Unrelated note' });
  const events = (await history()).events;
  expect(events).toHaveLength(3);
  expect(events.filter((e) => e.kind === 'opinion').map((e) => [e.before, e.after])).toEqual(
    expect.arrayContaining([
      ['meh', 'favorite'],
      ['favorite', null],
    ]),
  );
  expect((await call(`/lists/${list.id}/history`, 'historyother')).status).toBe(404);
  expect((await call(`/lists/${list.id}/history`, null)).status).toBe(401);
  expect((await call(`/lists/${list.id}/history?cursor=bad`, owner)).status).toBe(400);
  expect((await call(`/lists/${list.id}/history?until=NaN`, owner)).status).toBe(400);
  const opinion = events.find((e) => e.kind === 'opinion')!;
  expect((await call(`/history/${opinion.id}`, 'historyother')).status).toBe(404);
  expect((await call(`/history/${opinion.id}`, owner)).status).toBe(200);
  expect(
    (
      await call(`/history/${opinion.id}/note`, 'historyother', 'PUT', {
        reason: 'Bad',
        logId: null,
        expectedRevision: 0,
      })
    ).status,
  ).toBe(404);
  const visit = (await (
    await call(`/lists/${list.id}/logs`, owner, 'POST', {
      itemId: item.id,
      happenedOn: '2026-10-01',
      note: 'Changed my mind',
    })
  ).json()) as { log: Log };
  expect(
    (
      await call(`/history/${opinion.id}/note`, owner, 'PUT', {
        reason: 'A second visit',
        logId: visit.log.id,
        expectedRevision: 0,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await call(`/history/${opinion.id}/note`, owner, 'PUT', {
        reason: 'Stale',
        logId: null,
        expectedRevision: 0,
      })
    ).status,
  ).toBe(409);
  const rank = events.find((e) => e.kind === 'rank')!;
  expect(
    (
      await call(`/history/${rank.id}/note`, owner, 'PUT', {
        reason: 'A visit',
        logId: visit.log.id,
        expectedRevision: 0,
      })
    ).status,
  ).toBe(400);
  expect(
    (await archiveAction(list.id, owner, { action: 'move', itemIds: [item.id], destinationId: other.id }))
      .status,
  ).toBe(200);
  expect((await history()).events.filter((e) => e.kind === 'opinion')).toEqual([]);
  const moved = (await history(other.id)).events;
  expect(moved).toHaveLength(2);
  expect(moved.find((e) => e.id === opinion.id)).toMatchObject({
    reason: 'A second visit',
    logId: visit.log.id,
  });
  await call(`/items/${second.id}`, owner, 'DELETE');
  const remaining = await history();
  expect(
    remaining.events.every(
      (e) => e.kind !== 'rank' || [...e.before, ...e.after].every((id) => id !== second.id),
    ),
  ).toBe(true);
  expect(remaining.events.some((e) => e.kind === 'rank' && e.after.includes(null))).toBe(true);
  await call(`/logs/${visit.log.id}`, owner, 'DELETE');
  expect((await history(other.id)).events.find((e) => e.id === opinion.id)?.logId).toBeNull();
  const exported = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(exported.schemaVersion).toBe(11);
  expect(exported.tasteHistory).toHaveLength(remaining.events.length + 2);
  expect(exported.tasteHistory.find((e) => e.id === opinion.id)?.logId).toBeNull();
  const restored = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=historyrestore',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(exported),
    },
    platform.env,
    platform.ctx,
  );
  expect(restored.status).toBe(201);
  const roundTrip = archiveFile.parse(await (await call('/export/records', 'historyrestore')).json());
  expect(roundTrip.tasteHistory).toHaveLength(exported.tasteHistory.length);
  expect(roundTrip.tasteHistory.some((e) => exported.tasteHistory.some((old) => old.id === e.id))).toBe(
    false,
  );
  expect(roundTrip.tasteHistory.map((e) => [e.kind, e.reason, e.createdAt])).toEqual(
    exported.tasteHistory.map((e) => [e.kind, e.reason, e.createdAt]),
  );
  expect(roundTrip.tasteHistory.some((e) => e.kind === 'rank' && e.after.includes(null))).toBe(true);
});

test('history pagination retains tied dates, hides unavailable parents and guards visit ownership', async () => {
  const owner = 'historypages',
    list = await archiveCollection(owner, 'History pages');
  const item = await archiveItem(owner, list.id, 'A find'),
    other = await archiveItem(owner, list.id, 'Another find');
  const created = (await (
    await call(`/lists/${list.id}/logs`, owner, 'POST', { itemId: other.id, happenedOn: '2026-10-01' })
  ).json()) as { log: Log };
  await platform.env.DB.prepare("UPDATE items SET decision='favorite' WHERE id=?").bind(item.id).run();
  const first = (await (
    await call(`/lists/${list.id}/history`, owner)
  ).json()) as import('../src/shared/taste-history').HistoryPage;
  expect(
    (
      await call(`/history/${first.events[0].id}/note`, owner, 'PUT', {
        reason: 'Wrong visit',
        logId: created.log.id,
        expectedRevision: 0,
      })
    ).status,
  ).toBe(409);
  await platform.env.DB.batch(
    Array.from({ length: 55 }, (_, i) =>
      platform.env.DB.prepare(
        "INSERT INTO taste_history (id,owner_id,kind,item_id,before_json,after_json,created_at) VALUES(?,?,'opinion',?,'null','\"meh\"',?)",
      ).bind(i.toString(16).padStart(32, '0'), owner, item.id, 100),
    ),
  );
  const read = async (cursor = '') =>
    (await (
      await call(`/lists/${list.id}/history?cursor=${cursor}`, owner)
    ).json()) as import('../src/shared/taste-history').HistoryPage;
  const a = await read(),
    b = await read(a.next!);
  expect(a.events).toHaveLength(50);
  expect(b.events).toHaveLength(6);
  expect(b.next).toBeNull();
  expect(new Set([...a.events, ...b.events].map((e) => e.id)).size).toBe(56);
  const older = (await (
    await call(`/lists/${list.id}/history?until=101`, owner)
  ).json()) as import('../src/shared/taste-history').HistoryPage;
  expect(older.events.every((e) => e.createdAt === 100)).toBe(true);
  await call(`/lists/${list.id}`, owner, 'DELETE');
  expect((await call(`/lists/${list.id}/history`, owner)).status).toBe(404);
  expect(
    (
      await call(`/history/${first.events[0].id}/note`, owner, 'PUT', {
        reason: 'Trashed',
        logId: null,
        expectedRevision: 0,
      })
    ).status,
  ).toBe(404);
});

test('history exports report their bounds without omitting excess events', async () => {
  const owner = 'historycapacity',
    list = await archiveCollection(owner, 'Long history'),
    item = await archiveItem(owner, list.id, 'One');
  await platform.env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<10001)
 INSERT INTO taste_history (id,owner_id,kind,item_id,before_json,after_json,created_at)
 SELECT lower(hex(randomblob(16))),?,'opinion',?,'null','"meh"',i FROM n`,
  )
    .bind(owner, item.id)
    .run();
  const tooMany = await call('/export/records', owner);
  expect(tooMany.status).toBe(413);
  expect(await tooMany.json()).toMatchObject({ error: 'HISTORY_EXPORT_TOO_LARGE' });
  await platform.env.DB.prepare('DELETE FROM taste_history WHERE owner_id=? AND created_at>9999')
    .bind(owner)
    .run();
  await platform.env.DB.prepare('UPDATE taste_history SET reason=? WHERE owner_id=?')
    .bind('a'.repeat(2000), owner)
    .run();
  expect((await call('/export/backup', owner)).status).toBe(413);
  await platform.env.DB.prepare('DELETE FROM lists WHERE owner_id=?').bind(owner).run();
});

async function connectRecords(owner: string, body: unknown, key = crypto.randomUUID()) {
  return app.request(
    'https://worth.test/api/connections',
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    },
    platform.env,
    platform.ctx,
  );
}
test('private connections retry exactly, reject duplicate pairs and stale reasons, and follow records', async () => {
  const owner = 'connectionowner',
    list = await archiveCollection(owner, 'Books'),
    other = await archiveCollection(owner, 'Editions');
  const a = await archiveItem(owner, list.id, 'First edition', {
      decision: 'meh',
      context: { location: 'Bookshop', version: 'Hardback' },
    }),
    b = await archiveItem(owner, other.id, 'Second edition');
  const payload = { fromId: a.id, toId: b.id, kind: 'edition', reason: 'Same story' },
    key = crypto.randomUUID();
  const response = await connectRecords(owner, payload, key);
  expect(response.status).toBe(201);
  const { connection } = (await response.json()) as {
    connection: import('../src/shared/connections').ConnectionView;
  };
  expect((await connectRecords(owner, payload, key)).status).toBe(201);
  expect((await connectRecords(owner, { ...payload, reason: 'Changed' }, key)).status).toBe(409);
  expect((await connectRecords(owner, { ...payload, fromId: b.id, toId: a.id })).status).toBe(409);
  expect((await call('/connections', null)).status).toBe(401);
  expect(await (await call('/connections', 'connectionother')).json()).toEqual({ connections: [] });
  expect((await call(`/connections/${connection.id}`, 'connectionother')).status).toBe(404);
  expect(
    (
      await call(`/connections/${connection.id}`, owner, 'PUT', {
        reason: 'Private reason',
        expectedRevision: 0,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await call(`/connections/${connection.id}`, owner, 'PUT', {
        reason: 'Stale reason',
        expectedRevision: 0,
      })
    ).status,
  ).toBe(409);
  await call(`/lists/${other.id}`, owner, 'PATCH', { archived: true });
  const read = (await (await call('/connections', owner)).json()) as {
    connections: import('../src/shared/connections').ConnectionView[];
  };
  expect(read.connections[0].from.archived || read.connections[0].to.archived).toBe(true);
  expect(read.connections[0].reason).toBe('Private reason');
  expect([read.connections[0].from, read.connections[0].to].find((node) => node.id === a.id)?.detail).toBe(
    'Bookshop · Hardback',
  );
  await call(`/items/${a.id}`, owner, 'DELETE');
  expect(await (await call('/connections', owner)).json()).toEqual({ connections: [] });
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'item', id: a.id }] })).status,
  ).toBe(200);
  expect(
    (await archiveAction(list.id, owner, { action: 'move', itemIds: [a.id], destinationId: other.id }))
      .status,
  ).toBe(200);
  const moved = (await (await call('/connections', owner)).json()) as {
    connections: import('../src/shared/connections').ConnectionView[];
  };
  expect(moved.connections).toHaveLength(1);
  expect(moved.connections[0].from.listId).toBe(other.id);
  expect(moved.connections[0].to.listId).toBe(other.id);
  expect((await call(`/connections/${connection.id}`, owner, 'DELETE', { expectedRevision: 0 })).status).toBe(
    409,
  );
  expect((await call(`/connections/${connection.id}`, owner, 'DELETE', { expectedRevision: 1 })).status).toBe(
    204,
  );
  expect((await connectRecords(owner, payload, key)).status).toBe(410);
  expect((await connectRecords(owner, payload)).status).toBe(201);
  expect(((await (await call(`/items/${a.id}`, owner)).json()) as { item: Item }).item.decision).toBe('meh');
});

test('replacement chains reject loops and backup remapping preserves directions and reasons', async () => {
  const owner = 'replacementowner',
    list = await archiveCollection(owner, 'Equipment');
  const a = await archiveItem(owner, list.id, 'New'),
    b = await archiveItem(owner, list.id, 'Middle'),
    d = await archiveItem(owner, list.id, 'Old');
  expect(
    (await connectRecords(owner, { fromId: a.id, toId: b.id, kind: 'replaces', reason: '' })).status,
  ).toBe(400);
  expect(
    (await connectRecords(owner, { fromId: a.id, toId: b.id, kind: 'replaces', reason: 'Lighter' })).status,
  ).toBe(201);
  expect(
    (await connectRecords(owner, { fromId: b.id, toId: d.id, kind: 'replaces', reason: 'Quieter' })).status,
  ).toBe(201);
  expect(
    (await connectRecords(owner, { fromId: d.id, toId: a.id, kind: 'replaces', reason: 'Would loop' }))
      .status,
  ).toBe(409);
  const exported = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(exported.connections).toHaveLength(2);
  expect(exported.schemaVersion).toBe(11);
  const restored = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=connectionrestore',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(exported),
    },
    platform.env,
    platform.ctx,
  );
  expect(restored.status).toBe(201);
  const round = archiveFile.parse(await (await call('/export/records', 'connectionrestore')).json());
  expect(round.connections).toHaveLength(2);
  for (const connection of round.connections) {
    expect(exported.connections.some((c) => c.id === connection.id)).toBe(false);
    expect(round.items.some((i) => i.id === connection.fromId)).toBe(true);
    expect(round.items.some((i) => i.id === connection.toId)).toBe(true);
  }
  expect(round.connections.map((c) => c.reason).sort()).toEqual(['Lighter', 'Quieter']);
  const invalid = {
    ...exported,
    connections: [
      ...exported.connections,
      { ...exported.connections[0], id: crypto.randomUUID(), fromId: d.id, toId: a.id },
    ],
  };
  expect(archiveFile.safeParse(invalid).success).toBe(false);
});

test('connection capacity is atomic and a failed restore retries without partial records', async () => {
  const owner = 'connectioncapacity',
    list = await archiveCollection(owner, 'Many links'),
    first = '00000000-0000-4000-8000-000000000001';
  await platform.env.DB.prepare(
    "INSERT INTO items(id,list_id,owner_id,title,created_at,updated_at) VALUES(?,?,?,'Center',1,1)",
  )
    .bind(first, list.id, owner)
    .run();
  await platform.env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1001)
 INSERT INTO items(id,list_id,owner_id,title,created_at,updated_at) SELECT '10000000-0000-4000-8000-'||printf('%012d',i),?,?,'Linked '||i,1,1 FROM n`,
  )
    .bind(list.id, owner)
    .run();
  await platform.env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1000)
 INSERT INTO record_connections(id,owner_id,from_id,to_id,kind,reason,fingerprint,created_at)
 SELECT '60000000-0000-4000-8000-'||printf('%012d',i),?,?,'10000000-0000-4000-8000-'||printf('%012d',i),'related','','seeded',i FROM n`,
  )
    .bind(owner, first)
    .run();
  const tooMany = await connectRecords(owner, {
    fromId: first,
    toId: '10000000-0000-4000-8000-000000001001',
    kind: 'related',
    reason: '',
  });
  expect(tooMany.status).toBe(409);
  expect(await tooMany.json()).toMatchObject({ error: 'CONNECTION_LIMIT' });
  const sourceOwner = 'connectionsource',
    sourceList = await archiveCollection(sourceOwner, 'Source');
  const a = await archiveItem(sourceOwner, sourceList.id, 'A'),
    b = await archiveItem(sourceOwner, sourceList.id, 'B');
  expect(
    (await connectRecords(sourceOwner, { fromId: a.id, toId: b.id, kind: 'related', reason: '' })).status,
  ).toBe(201);
  const file = await (await call('/export/records', sourceOwner)).json(),
    key = crypto.randomUUID();
  const restore = () =>
    app.request(
      'https://worth.test/api/import',
      {
        method: 'POST',
        headers: {
          Cookie: `preview_user=${owner}`,
          Origin: 'https://worth.test',
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify(file),
      },
      platform.env,
      platform.ctx,
    );
  expect((await restore()).status).toBe(409);
  expect(((await (await call('/lists', owner)).json()) as { lists: ListDetail[] }).lists).toHaveLength(1);
  expect(
    (
      await call('/connections/60000000-0000-4000-8000-000000000001', owner, 'DELETE', {
        expectedRevision: 0,
      })
    ).status,
  ).toBe(204);
  expect((await restore()).status).toBe(201);
  expect((await restore()).status).toBe(201);
  expect(((await (await call('/lists', owner)).json()) as { lists: ListDetail[] }).lists).toHaveLength(2);
  const count = await platform.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM record_connections WHERE owner_id=? AND removed_at IS NULL',
  )
    .bind(owner)
    .first<{ n: number }>();
  expect(count?.n).toBe(1000);
  await platform.env.DB.prepare('DELETE FROM lists WHERE owner_id=?').bind(owner).run();
});

test('calendar separates owner plans from actual logs, uses snoozed days and retains dates in backups', async () => {
  const owner = 'calendarowner',
    list = await archiveCollection(owner, 'Things to revisit');
  const item = await archiveItem(owner, list.id, 'A plan', {
    context: { revisit: { on: '2026-10-17', snoozedUntil: '2026-11-03' } },
  });
  const logResponse = await call(`/lists/${list.id}/logs`, owner, 'POST', {
    itemId: item.id,
    happenedOn: '2026-10-17',
  });
  expect(logResponse.status).toBe(201);
  const read = async (month: string, day: string, archived = '0') => {
    const response = await call(`/calendar?month=${month}&day=${day}&archived=${archived}`, owner);
    expect(response.status).toBe(200);
    return (await response.json()) as import('../src/shared/activity-calendar').ActivityCalendar;
  };
  const activity = await legacyList(owner);
  await platform.env.DB.prepare(
    "INSERT INTO logs(id,list_id,owner_id,title,happened_on,created_at,updated_at) VALUES(?,?,?,'Old walk','2026-10-17',1,1)",
  )
    .bind(crypto.randomUUID(), activity.id, owner)
    .run();
  const october = await read('2026-10', '2026-10-17');
  expect(october.days).toEqual([{ day: '2026-10-17', planned: 0, visits: 1, activities: 0 }]);
  expect(october.entries.map((entry) => entry.kind)).toEqual(['visit']);
  const november = await read('2026-11', '2026-11-03');
  expect(november.entries).toMatchObject([
    { id: item.id, kind: 'revisit', originalDay: '2026-10-17', day: '2026-11-03' },
  ]);
  expect((await call('/calendar?month=2026-02&day=2026-02-30&archived=0', owner)).status).toBe(400);
  expect(
    (
      (await call('/calendar?month=2026-11&day=2026-11-03&archived=0', 'calendarstranger').then((r) =>
        r.json(),
      )) as { entries: unknown[] }
    ).entries,
  ).toEqual([]);
  expect((await call('/calendar?month=2026-11&day=2026-11-03&archived=0', null)).status).toBe(401);
  const exported = (await call('/export/records', owner).then((r) => r.json())) as ArchiveFile;
  expect(exported.items[0].context.revisit).toEqual({ on: '2026-10-17', snoozedUntil: '2026-11-03' });
  const restore = await app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: 'preview_user=calendarrestore',
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(exported),
    },
    platform.env,
    platform.ctx,
  );
  expect(restore.status).toBe(201);
  const restored = (await call('/calendar?month=2026-11&day=2026-11-03&archived=0', 'calendarrestore').then(
    (r) => r.json(),
  )) as import('../src/shared/activity-calendar').ActivityCalendar;
  expect(restored.entries[0]).toMatchObject({
    originalDay: '2026-10-17',
    day: '2026-11-03',
    title: 'A plan',
  });
  expect(restored.entries[0].id).not.toBe(item.id);
  await call(`/lists/${list.id}`, owner, 'PATCH', { archived: true });
  expect((await read('2026-11', '2026-11-03')).entries).toEqual([]);
  expect((await read('2026-11', '2026-11-03', '1')).entries[0].archived).toBe(true);
  await call(`/items/${item.id}`, owner, 'DELETE');
  expect((await read('2026-11', '2026-11-03', '1')).entries).toEqual([]);
  expect((await read('2026-10', '2026-10-17', '1')).entries).toEqual([]);
});

test('dated Unfiled visits agree across the calendar, period and year before and after filing', async () => {
  const owner = 'journalrecaps',
    stranger = 'otherrecaps';
  const list = await archiveCollection(owner, 'Reading');
  const first = '2024-04-01',
    second = '2024-04-30';
  const find = await inboxFind(owner, 'Goodnight', {
    memory: { happenedOn: first, reaction: 'favorite' },
    note: 'Quiet morning',
    context: { revisit: { on: second } },
  });
  await inboxFind(owner, 'Just a name');
  await inboxFind(stranger, 'Private', { memory: { happenedOn: first } });
  const response = await inboxRequest(owner, '/inbox/' + find.id + '/visits', {
    expectedRevision: find.revision,
    happenedOn: second,
    note: 'Before bed',
    context: { reaction: 'meh' },
    useAsOverall: false,
    photo: btoa(String.fromCharCode(...new Uint8Array(unfiledPng))),
  });
  expect(response.status).toBe(201);
  const { entry } = (await response.json()) as { entry: InboxEntry };
  const visit = entry.visits![0].id;
  const read = async (path: string, who = owner) => {
    const res = await call(path, who);
    expect(res.status).toBe(200);
    return res.json();
  };
  const agenda = '/calendar?month=2024-04&archived=0&day=';
  const period = '/retrospective?from=' + first + '&to=' + second + '&archived=0&startOffset=0&endOffset=0';
  const year = '/year-review?year=2024';
  expect(await read(agenda + first)).toMatchObject({
    days: [
      { day: first, planned: 0, visits: 1 },
      { day: second, planned: 1, visits: 1 },
    ],
    entries: [{ id: find.id, kind: 'visit', inboxId: find.id, listId: null, title: 'Goodnight' }],
  });
  expect(await read(agenda + second)).toMatchObject({
    entries: [
      { kind: 'inbox', id: find.id },
      { kind: 'visit', id: visit, inboxId: find.id },
    ],
  });
  expect(await read(period)).toMatchObject({
    counts: { revisits: 2 },
    logs: [
      { id: visit, inboxId: find.id, note: 'Before bed', happenedOn: second },
      { id: find.id, inboxId: find.id, note: 'Quiet morning', happenedOn: first },
    ],
  });
  expect(await read(period + '&list=' + list.id)).toMatchObject({ counts: { revisits: 0 }, logs: [] });
  expect(await read(period, stranger)).toMatchObject({
    counts: { revisits: 1 },
    logs: [{ title: 'Private' }],
  });
  expect(await read(year)).toMatchObject({
    visits: 2,
    mostVisited: {
      id: find.id,
      listId: null,
      title: 'Goodnight',
      visits: 2,
      photo: '/api/inbox-visits/' + visit + '/photo',
    },
  });
  expect(await read(year, stranger)).toMatchObject({ visits: 1, mostVisited: null });
  const db = platform.env.DB;
  await db.prepare('UPDATE inbox_visits SET trashed_at=1 WHERE id=?').bind(visit).run();
  expect(await read(year)).toMatchObject({ visits: 1, mostVisited: null });
  expect(await read(agenda + second)).toMatchObject({ entries: [{ kind: 'inbox' }] });
  await db.prepare('UPDATE inbox_visits SET trashed_at=NULL WHERE id=?').bind(visit).run();
  await db.prepare('UPDATE inbox_entries SET trashed_at=1 WHERE id=?').bind(find.id).run();
  expect(await read(period)).toMatchObject({ counts: { revisits: 0 }, logs: [] });
  expect(await read(agenda + first)).toMatchObject({ days: [], entries: [] });
  expect(await read(year)).toMatchObject({ visits: 0, mostVisited: null });
  await db.prepare('UPDATE inbox_entries SET trashed_at=NULL WHERE id=?').bind(find.id).run();
  const filed = await inboxRequest(owner, '/inbox/' + find.id + '/file', {
    targetListId: list.id,
    expectedRevision: entry.revision,
  });
  expect(filed.status).toBe(201);
  expect(await read(period)).toMatchObject({
    counts: { revisits: 2 },
    logs: [{ listId: list.id }, { listId: list.id }],
  });
  expect(await read(period + '&list=' + list.id)).toMatchObject({ counts: { revisits: 2 } });
  expect(await read(agenda + first)).toMatchObject({ entries: [{ listId: list.id, kind: 'visit' }] });
  expect(await read(year)).toMatchObject({ visits: 2, mostVisited: { listId: list.id, visits: 2 } });
});

test('calendar counts complete days while paging entries and follows Inbox filing without duplicated plans', async () => {
  const owner = 'calendarpages',
    list = await archiveCollection(owner, 'Many plans');
  const find = await inboxFind(owner, 'Unfiled plan', { context: { revisit: { on: '2026-11-03' } } });
  const now = Date.now();
  await platform.env.DB.batch(
    Array.from({ length: 55 }, (_, i) =>
      platform.env.DB.prepare(
        'INSERT INTO items(id,owner_id,list_id,title,context_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
      ).bind(
        crypto.randomUUID(),
        owner,
        list.id,
        `Plan ${i}`,
        JSON.stringify(itemContext.parse({ revisit: { on: '2026-11-03' } })),
        now,
        now,
      ),
    ),
  );
  const response = await call('/calendar?month=2026-11&day=2026-11-03&archived=0', owner);
  const first = (await response.json()) as import('../src/shared/activity-calendar').ActivityCalendar;
  expect(first.days).toEqual([{ day: '2026-11-03', planned: 56, visits: 0, activities: 0 }]);
  expect(first.entries).toHaveLength(50);
  expect(first.entries.some((entry) => entry.kind === 'inbox' && entry.id === find.id)).toBe(true);
  const second = (await call(
    `/calendar?month=2026-11&day=2026-11-03&archived=0&after=${encodeURIComponent(first.next!)}`,
    owner,
  ).then((r) => r.json())) as import('../src/shared/activity-calendar').ActivityCalendar;
  expect(second.entries).toHaveLength(6);
  expect(second.next).toBeNull();
  expect(new Set([...first.entries, ...second.entries].map((e) => `${e.kind}:${e.id}`)).size).toBe(56);
  const filing = await inboxRequest(owner, `/inbox/${find.id}/file`, {
    targetListId: list.id,
    expectedRevision: find.revision,
  });
  expect(filing.status).toBe(201);
  const after = (await call('/calendar?month=2026-11&day=2026-11-03&archived=0', owner).then((r) =>
    r.json(),
  )) as import('../src/shared/activity-calendar').ActivityCalendar;
  expect(after.days[0].planned).toBe(56);
  expect(after.entries.every((entry) => entry.kind !== 'inbox')).toBe(true);
});

test('photo gallery migration retains existing item, visit and trashed source originals', async () => {
  const owner = 'gallerymigration';
  for (const [kind, recordId] of [
    ['items', 'a2222222-2222-4222-8222-222222222222'],
    ['logs', 'a3333333-3333-4333-8333-333333333333'],
  ] as const) {
    const response = await call(`/${kind}/${recordId}/photos`, owner);
    expect(response.status).toBe(200);
    const { gallery } = (await response.json()) as {
      gallery: import('../src/shared/photo-gallery').PhotoGallery;
    };
    expect(gallery.entries).toHaveLength(1);
    expect(gallery.coverId).toBe(gallery.entries[0].id);
    expect(gallery.entries[0].source.available).toBe(true);
    expect((await call(`/${kind}/${recordId}/photos/${gallery.coverId}`, owner)).status).toBe(200);
    expect((await call(`/${kind}/${recordId}/photos/${gallery.coverId}`, 'gallerystranger')).status).toBe(
      404,
    );
  }
  const trashedId = 'a4444444-4444-4444-8444-444444444444';
  expect((await call(`/items/${trashedId}/photos`, owner)).status).toBe(404);
  await platform.env.DB.prepare('UPDATE items SET trashed_at=NULL WHERE id=?').bind(trashedId).run();
  expect(
    (
      (await call(`/items/${trashedId}/photos`, owner).then((r) => r.json())) as {
        gallery: import('../src/shared/photo-gallery').PhotoGallery;
      }
    ).gallery.entries,
  ).toHaveLength(1);
});

async function galleryUpload(
  owner: string,
  kind: 'items' | 'logs',
  recordId: string,
  key: string,
  revision: number,
  bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
) {
  return app.request(
    `https://worth.test/api/${kind}/${recordId}/photos/${key}`,
    {
      method: 'PUT',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'image/png',
        'X-Worth-Gallery-Revision': String(revision),
      },
      body: bytes,
    },
    platform.env,
    platform.ctx,
  );
}
test('galleries preserve original bytes while captions, arrows, order and cover have revision checks', async () => {
  const owner = 'galleryowner',
    list = await archiveCollection(owner, 'Photos'),
    item = await archiveItem(owner, list.id, 'A memory'),
    a = crypto.randomUUID(),
    b = crypto.randomUUID();
  const first = await galleryUpload(owner, 'items', item.id, a, 0);
  expect(first.status).toBe(200);
  const second = await galleryUpload(
    owner,
    'items',
    item.id,
    b,
    1,
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 2]),
  );
  expect(second.status).toBe(200);
  const album = ((await second.json()) as { gallery: import('../src/shared/photo-gallery').PhotoGallery })
    .gallery;
  expect(album.entries.map((entry) => entry.id)).toEqual([a, b]);
  expect(album.coverId).toBe(b);
  const entries = album.entries.map(({ id, caption, arrows }) => ({ id, caption, arrows })).reverse();
  entries[1].caption = 'A separate caption';
  entries[1].arrows = [
    { id: crypto.randomUUID(), fromX: 0.1, fromY: 0.2, toX: 0.8, toY: 0.9, label: 'This corner' },
  ];
  expect(
    (await call(`/items/${item.id}/photos`, owner, 'PUT', { expectedRevision: 2, entries, coverId: a }))
      .status,
  ).toBe(200);
  expect(
    (await call(`/items/${item.id}/photos`, owner, 'PUT', { expectedRevision: 2, entries, coverId: b }))
      .status,
  ).toBe(409);
  // A guessed future revision must never apply a stale snapshot across another write.
  expect(
    (await call(`/items/${item.id}/photos`, owner, 'PUT', { expectedRevision: 4, entries, coverId: b }))
      .status,
  ).toBe(409);
  expect((await galleryUpload(owner, 'items', item.id, crypto.randomUUID(), 4)).status).toBe(409);
  const original = await call(`/items/${item.id}/photos/${a}`, owner);
  expect(Array.from(new Uint8Array(await original.arrayBuffer()))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(
    Array.from(new Uint8Array(await (await call(`/items/${item.id}/photo`, owner)).arrayBuffer())),
  ).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const saved = (await call(`/items/${item.id}/photos`, owner).then((r) => r.json())) as {
    gallery: import('../src/shared/photo-gallery').PhotoGallery;
  };
  expect(saved.gallery.entries[1]).toMatchObject({
    id: a,
    caption: 'A separate caption',
    arrows: entries[1].arrows,
  });
  expect(
    ((await call(`/items/${item.id}`, owner).then((r) => r.json())) as { item: Item }).item.decision,
  ).toBeNull();
  expect((await call(`/items/${item.id}/photos`, 'galleryother')).status).toBe(404);
  expect((await call(`/items/${item.id}/photos`, null)).status).toBe(401);
  expect(
    (
      await call(`/items/${item.id}/photos`, owner, 'PUT', {
        expectedRevision: 3,
        entries: entries.slice(1),
        coverId: a,
      })
    ).status,
  ).toBe(409);
});

test('an exact photo retry succeeds when its first upload commits before the gallery read', async () => {
  const owner = 'galleryinterleave',
    list = await archiveCollection(owner, 'Retry timing'),
    item = await archiveItem(owner, list.id, 'A memory'),
    key = crypto.randomUUID(),
    bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  let committed = false;
  const db = new Proxy(platform.env.DB, {
    get(target, property) {
      if (property === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          if (!committed) {
            // The retry found no asset; the original commits before its gallery snapshot.
            committed = true;
            expect((await galleryUpload(owner, 'items', item.id, key, 0, bytes)).status).toBe(200);
          }
          return target.batch(statements);
        };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const gallery = await addGalleryPhoto(db, owner, 'items', item.id, key, bytes, 'image/png', 0);
  expect(committed).toBe(true);
  expect(gallery.revision).toBe(1);
  expect(gallery.entries.map((entry) => entry.id)).toEqual([key]);
  expect(
    Array.from(new Uint8Array(await (await call(`/items/${item.id}/photos/${key}`, owner)).arrayBuffer())),
  ).toEqual(Array.from(bytes));
});

test('photo uploads retry immutably, removed originals cannot resurrect, and capacity is atomic', async () => {
  const owner = 'galleryretries',
    list = await archiveCollection(owner, 'Retry photos'),
    item = await archiveItem(owner, list.id, 'A memory'),
    key = crypto.randomUUID();
  const responses = await Promise.all([
    galleryUpload(owner, 'items', item.id, key, 0),
    galleryUpload(owner, 'items', item.id, key, 0),
  ]);
  expect(responses.map((r) => r.status)).toEqual([200, 200]);
  expect(
    (
      await galleryUpload(
        owner,
        'items',
        item.id,
        key,
        0,
        new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]),
      )
    ).status,
  ).toBe(409);
  expect(
    (await call(`/items/${item.id}/photos/${key}`, owner, 'DELETE', { expectedRevision: 0 })).status,
  ).toBe(409);
  expect(
    (await call(`/items/${item.id}/photos/${key}`, owner, 'DELETE', { expectedRevision: 1 })).status,
  ).toBe(200);
  expect((await galleryUpload(owner, 'items', item.id, key, 0)).status).toBe(410);
  expect((await call(`/items/${item.id}/photo`, owner)).status).toBe(404);
  let revision = 2;
  for (let i = 0; i < 11; i++) {
    expect((await galleryUpload(owner, 'items', item.id, crypto.randomUUID(), revision++)).status).toBe(200);
  }
  const race = await Promise.all([
    galleryUpload(owner, 'items', item.id, crypto.randomUUID(), revision),
    galleryUpload(owner, 'items', item.id, crypto.randomUUID(), revision),
  ]);
  expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  const album = (
    (await call(`/items/${item.id}/photos`, owner).then((r) => r.json())) as {
      gallery: import('../src/shared/photo-gallery').PhotoGallery;
    }
  ).gallery;
  expect(album.entries).toHaveLength(12);
  await expect(
    platform.env.DB.prepare(
      'INSERT INTO photo_assets(id,owner_id,item_id,content_type,created_at) VALUES(?,?,?,?,?)',
    )
      .bind(crypto.randomUUID(), owner, item.id, 'image/png', Date.now())
      .run(),
  ).rejects.toThrow('photo gallery full');
  await expect(
    platform.env.DB.prepare(
      'INSERT INTO photo_assets(id,owner_id,item_id,content_type,created_at) VALUES(?,?,?,?,?)',
    )
      .bind(crypto.randomUUID(), 'gallerywrongowner', item.id, 'image/png', Date.now())
      .run(),
  ).rejects.toThrow('photo owner changed');

  expect((await galleryUpload(owner, 'items', item.id, crypto.randomUUID(), album.revision)).status).toBe(
    409,
  );
  await call(`/items/${item.id}`, owner, 'DELETE');
  expect((await call(`/items/${item.id}/photos/${album.entries[0].id}`, owner)).status).toBe(404);
});

async function importGalleryFile(owner: string, file: unknown) {
  return app.request(
    'https://worth.test/api/import',
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(file),
    },
    platform.env,
    platform.ctx,
  );
}
test('version 5 gallery backups preserve all originals and independent metadata, while records-only restores retain missing-source recovery', async () => {
  const owner = 'gallerybackup',
    list = await archiveCollection(owner, 'Photo keepsakes'),
    item = await archiveItem(owner, list.id, 'A memory'),
    a = crypto.randomUUID(),
    b = crypto.randomUUID();
  expect((await galleryUpload(owner, 'items', item.id, a, 0)).status).toBe(200);
  expect(
    (await galleryUpload(owner, 'items', item.id, b, 1, new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 2])))
      .status,
  ).toBe(200);
  const entries = [
    { id: b, caption: 'Second first', arrows: [] },
    {
      id: a,
      caption: 'Earlier original',
      arrows: [{ id: crypto.randomUUID(), fromX: 0.2, fromY: 0.2, toX: 0.8, toY: 0.8, label: 'Look here' }],
    },
  ];
  expect(
    (await call(`/items/${item.id}/photos`, owner, 'PUT', { expectedRevision: 2, entries, coverId: a }))
      .status,
  ).toBe(200);
  const response = await call('/export/backup', owner);
  expect(response.status).toBe(200);
  const backup = archiveFile.parse(await response.json());
  expect(backup.schemaVersion).toBe(11);
  expect(backup.photoAssets).toHaveLength(2);
  expect(backup.photos.map((p) => p.kind)).toEqual(['asset', 'asset']);
  expect(backup.items[0].gallery.map((entry) => entry.caption)).toEqual(['Second first', 'Earlier original']);
  expect((await importGalleryFile('galleryrecipient', backup)).status).toBe(201);
  const round = archiveFile.parse(await call('/export/backup', 'galleryrecipient').then((r) => r.json()));
  expect(round.photoAssets).toHaveLength(2);
  expect(
    round.photoAssets.every(
      (source) => source.available && !backup.photoAssets.some((old) => old.id === source.id),
    ),
  ).toBe(true);
  expect(round.items[0].gallery.map((entry) => entry.caption)).toEqual(['Second first', 'Earlier original']);
  expect(round.items[0].gallery[1].arrows[0]).toMatchObject({ fromX: 0.2, toX: 0.8, label: 'Look here' });
  expect(round.items[0].coverPhotoId).toBe(round.items[0].gallery[1].id);
  expect(
    Array.from(
      new Uint8Array(
        await (await call(`/items/${round.items[0].id}/photo`, 'galleryrecipient')).arrayBuffer(),
      ),
    ),
  ).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const records = archiveFile.parse(await call('/export/records', owner).then((r) => r.json()));
  expect((await importGalleryFile('gallerytext', records)).status).toBe(201);
  const text = archiveFile.parse(await call('/export/backup', 'gallerytext').then((r) => r.json()));
  expect(text.photoAssets.every((source) => !source.available)).toBe(true);
  expect(text.photos).toEqual([]);
  expect(text.items[0].gallery[1].caption).toBe('Earlier original');
  expect(
    (await call(`/items/${text.items[0].id}/photos/${text.items[0].gallery[0].id}`, 'gallerytext')).status,
  ).toBe(404);
  expect((await call(`/items/${text.items[0].id}/photo`, 'gallerytext')).status).toBe(404);
  const corrupt = {
    ...backup,
    photos: backup.photos.map((photo, index) =>
      index ? photo : { ...photo, data: btoa(String.fromCharCode(137, 80, 78, 71, 13, 10, 26, 10, 99)) },
    ),
  };
  expect((await importGalleryFile('gallerycorrupt', corrupt)).status).toBe(400);
  expect(
    ((await call('/lists', 'gallerycorrupt').then((r) => r.json())) as { lists: unknown[] }).lists,
  ).toEqual([]);
  const legacy = {
    ...backup,
    schemaVersion: 1,
    photoAssets: [],
    items: backup.items.map((record) => ({ ...record, gallery: [], coverPhotoId: null })),
    photos: [{ ...backup.photos.find((photo) => photo.id === a)!, kind: 'item', id: item.id }],
  };
  expect((await importGalleryFile('gallerylegacy', legacy)).status).toBe(201);
  const oldRound = archiveFile.parse(await call('/export/backup', 'gallerylegacy').then((r) => r.json()));
  expect(oldRound.photoAssets).toHaveLength(1);
  expect(oldRound.items[0].coverPhotoId).toBe(oldRound.photoAssets[0].id);
  expect((await call(`/items/${oldRound.items[0].id}/photo`, 'gallerylegacy', 'DELETE')).status).toBe(204);
  expect((await call(`/items/${oldRound.items[0].id}/photo`, 'gallerylegacy')).status).toBe(404);
  const after = archiveFile.parse(await call('/export/backup', 'gallerylegacy').then((r) => r.json()));
  expect(after.photoAssets).toEqual([]);
  expect(after.items[0].gallery).toEqual([]);
});

test('a full gallery can save every allowed Unicode caption and arrow label without an accidental body-size limit', async () => {
  const owner = 'gallerytextbounds',
    list = await archiveCollection(owner, 'Many captions'),
    item = await archiveItem(owner, list.id, 'A memory');
  for (let revision = 0; revision < 12; revision++)
    expect((await galleryUpload(owner, 'items', item.id, crypto.randomUUID(), revision)).status).toBe(200);
  const { gallery } = (await call(`/items/${item.id}/photos`, owner).then((r) => r.json())) as {
    gallery: import('../src/shared/photo-gallery').PhotoGallery;
  };
  const entries = gallery.entries.map(({ id }) => ({
    id,
    caption: '눈'.repeat(500),
    arrows: Array.from({ length: 6 }, () => ({
      id: crypto.randomUUID(),
      fromX: 0.2,
      fromY: 0.2,
      toX: 0.7,
      toY: 0.7,
      label: '너'.repeat(120),
    })),
  }));
  const body = { expectedRevision: 12, entries, coverId: entries[0].id };
  expect(Buffer.byteLength(JSON.stringify(body))).toBeGreaterThan(32768);
  const response = await call(`/items/${item.id}/photos`, owner, 'PUT', body);
  expect(response.status).toBe(200);
  const saved = (await response.json()) as { gallery: import('../src/shared/photo-gallery').PhotoGallery };
  expect(
    saved.gallery.entries.every(
      (entry) =>
        entry.caption.length === 500 &&
        entry.arrows.length === 6 &&
        entry.arrows.every((arrow) => arrow.label.length === 120),
    ),
  ).toBe(true);
});

test('collection cover versions reject stale replacements and removals while exact retries cannot resurrect a removed cover', async () => {
  const owner = 'collageowner';
  const list = (
    (await (await call('/lists', owner, 'POST', { name: 'Collage', kind: 'collection' })).json()) as {
      list: ListDetail;
    }
  ).list;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pJ8AAAAASUVORK5CYII=',
    'base64',
  );
  const other = Buffer.concat([png, Buffer.from('other')]);
  const put = (bytes: Buffer, version: string, user = owner, method = 'PUT') =>
    app.request(
      `https://worth.test/api/lists/${list.id}/cover`,
      {
        method,
        headers: {
          Cookie: `preview_user=${user}`,
          Origin: 'https://worth.test',
          'Content-Type': 'image/png',
          'X-Worth-Cover-Revision': version,
        },
        ...(method === 'PUT' ? { body: new Uint8Array(bytes) } : {}),
      },
      platform.env,
      platform.ctx,
    );
  const start = String(list.coverRevision ?? 0);
  expect((await put(png, 'NaN')).status).toBe(400);
  expect((await put(png, start, 'collagestranger')).status).toBe(404);
  const initial = await put(png, start);
  expect(initial.status).toBe(200);
  const saved = (await initial.json()) as { revision: number };
  expect(saved.revision).toBe(1);
  expect((await put(png, start)).status).toBe(200);
  expect((await put(other, start)).status).toBe(409);
  expect((await put(png, start, owner, 'DELETE')).status).toBe(409);
  // A collection timestamp may repeat after other writes or clock changes; its cover counter cannot.
  await platform.env.DB.prepare('UPDATE lists SET updated_at=? WHERE id=?')
    .bind(list.updatedAt, list.id)
    .run();
  expect((await put(other, start)).status).toBe(409);
  await call(`/lists/${list.id}`, owner, 'PATCH', { name: 'Renamed while arranging' });
  expect(
    ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list.coverRevision,
  ).toBe(1);
  const concurrent = await Promise.all([
    put(other, String(saved.revision)),
    put(Buffer.concat([png, Buffer.from('third')]), String(saved.revision)),
  ]);
  expect(concurrent.map((r) => r.status).sort()).toEqual([200, 409]);
  const current = ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list;
  const staleGet = await app.request(
    `https://worth.test/api/lists/${list.id}/cover`,
    { headers: { Cookie: `preview_user=${owner}`, 'X-Worth-Cover-Revision': start } },
    platform.env,
    platform.ctx,
  );
  expect(staleGet.status).toBe(404);
  expect((await put(png, String(current.coverRevision ?? 0), owner, 'DELETE')).status).toBe(204);
  expect((await put(png, start)).status).toBe(409);
  expect((await call(`/lists/${list.id}/cover`, owner)).status).toBe(404);
  expect((await put(png, String((current.coverRevision ?? 0) + 100000))).status).toBe(409);
  const latest = ((await (await call(`/lists/${list.id}`, owner)).json()) as { list: ListDetail }).list;
  expect((await put(png, String(latest.coverRevision ?? 0))).status).toBe(200);
  const backup = (await (await call('/export/backup', owner)).json()) as ArchiveFile;
  // Cover bytes already use the existing full-backup representation.
  expect(backup.photos.some((p) => p.kind === 'list' && p.id === list.id)).toBe(true);
  await call(`/lists/${list.id}`, owner, 'DELETE');
  expect((await put(png, String(latest.coverRevision ?? 0))).status).toBe(404);
  expect((await call(`/lists/${list.id}/cover`, owner)).status).toBe(404);
});

test('a cover write rolls back if its collection is trashed between the owner read and transaction', async () => {
  const owner = 'collagerace';
  const list = (
    (await (await call('/lists', owner, 'POST', { name: 'Cover race', kind: 'collection' })).json()) as {
      list: ListDetail;
    }
  ).list;
  const db = platform.env.DB;
  let raced = false;
  const wrapped = new Proxy(db, {
    get(target, key) {
      if (key === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          raced = true;
          await target.prepare('UPDATE lists SET trashed_at=1 WHERE id=?').bind(list.id).run();
          return target.batch(statements);
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const response = await app.request(
    `https://worth.test/api/lists/${list.id}/cover`,
    {
      method: 'PUT',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'image/png',
        'X-Worth-Cover-Revision': String(list.coverRevision ?? 0),
      },
      body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    },
    { ...platform.env, DB: wrapped },
    platform.ctx,
  );
  expect(raced).toBe(true);
  expect(response.status).toBe(409);
  expect(await db.prepare('SELECT 1 FROM list_photos WHERE list_id=?').bind(list.id).first()).toBeNull();
});

function boardBody(reference?: { kind: 'item' | 'log'; id: string }) {
  return {
    kind: 'trip' as const,
    name: 'My trip',
    introduction: 'PRIVATE introduction',
    from: '2026-10-01',
    until: '2026-10-02',
    archived: false,
    entries: [
      {
        id: crypto.randomUUID(),
        name: 'My entered stop',
        note: 'PRIVATE stop note',
        day: '2026-10-02',
        time: '19:00',
        location: 'Entered location',
        reference: reference ?? null,
        referenceMissing: false,
        photo: false,
      },
    ],
  };
}
async function createTestBoard(
  owner: string,
  body: unknown,
  key: string = crypto.randomUUID(),
  db = platform.env.DB,
) {
  return app.request(
    'https://worth.test/api/boards',
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    },
    { ...platform.env, DB: db },
    platform.ctx,
  );
}
type BoardResult = { board: import('../src/shared/memory-boards').BoardView };

test('boards are owner scoped, exactly retryable and never change linked calls, notes or ranks', async () => {
  const owner = 'boardowner',
    list = await archiveCollection(owner, 'Places'),
    item = await archiveItem(owner, list.id, 'Current source', {
      note: 'Source private note',
      decision: 'meh',
    }),
    foreignList = await archiveCollection('boardother', 'Other'),
    foreign = await archiveItem('boardother', foreignList.id, 'Foreign'),
    body = boardBody({ kind: 'item', id: item.id }),
    key = crypto.randomUUID();
  expect((await call('/boards', null)).status).toBe(401);
  const creates = await Promise.all([createTestBoard(owner, body, key), createTestBoard(owner, body, key)]);
  expect(creates.map((r) => r.status)).toEqual([201, 201]);
  const { board } = (await creates[0].json()) as BoardResult;
  expect(board.entries[0].name).toBe('My entered stop');
  expect(board.sources).toHaveLength(1);
  expect(board.sources[0]).toMatchObject({ id: item.id, title: 'Current source', listId: list.id });
  expect(JSON.stringify(board.sources)).not.toContain('Source private note');
  expect((await call(`/boards/${key}`, 'boardother')).status).toBe(404);
  expect(await call('/boards', 'boardother').then((r) => r.json())).toEqual({ boards: [] });
  expect((await createTestBoard('boardother', body, key)).status).toBe(409);
  expect((await createTestBoard(owner, { ...body, name: 'Different' }, key)).status).toBe(409);
  expect((await createTestBoard(owner, boardBody({ kind: 'item', id: foreign.id }))).status).toBe(409);
  const changed = { ...body, name: 'Reviewed name' };
  expect((await call(`/boards/${key}`, owner, 'PUT', { board: changed, expectedRevision: 0 })).status).toBe(
    200,
  );
  expect((await call(`/boards/${key}`, owner, 'PUT', { board: body, expectedRevision: 0 })).status).toBe(409);
  expect((await call(`/boards/${key}`, owner, 'PUT', { board: body, expectedRevision: 500 })).status).toBe(
    409,
  );
  const original = ((await call(`/items/${item.id}`, owner).then((r) => r.json())) as { item: Item }).item;
  expect(original).toMatchObject({ decision: 'meh', note: 'Source private note' });
  expect(await call('/boards', owner).then((r) => r.json())).toMatchObject({
    boards: [{ id: key, revision: 1, name: 'Reviewed name', entryCount: 1, updatedAt: expect.any(Number) }],
  });
  expect((await call(`/boards/${key}`, owner, 'DELETE', { expectedRevision: 0 })).status).toBe(409);
  expect((await call(`/boards/${key}`, owner, 'DELETE', { expectedRevision: 1 })).status).toBe(204);
  expect((await call(`/boards/${key}`, owner, 'DELETE', { expectedRevision: 1 })).status).toBe(204);
  expect((await createTestBoard(owner, body, key)).status).toBe(410);
  expect((await call(`/items/${item.id}`, owner)).status).toBe(200);
  const visit = (
    (await call(`/lists/${list.id}/logs`, owner, 'POST', {
      itemId: item.id,
      title: 'Entered visit',
      happenedOn: '2026-10-02',
      note: 'PRIVATE visit note',
    }).then((r) => r.json())) as { log: Log }
  ).log;
  const visitBoard = (
    (await (await createTestBoard(owner, boardBody({ kind: 'log', id: visit.id }))).json()) as BoardResult
  ).board;
  expect(visitBoard.sources[0]).toMatchObject({
    kind: 'log',
    id: visit.id,
    title: 'Entered visit',
    listId: list.id,
  });
  expect(JSON.stringify(visitBoard.sources)).not.toContain('PRIVATE visit note');
  expect((await createTestBoard('boardother', boardBody({ kind: 'log', id: visit.id }))).status).toBe(409);
});

test('boards retain entered stops through source moves and Trash while rejecting new unavailable references', async () => {
  const owner = 'boardmissing',
    list = await archiveCollection(owner, 'First'),
    other = await archiveCollection(owner, 'Second'),
    item = await archiveItem(owner, list.id, 'Saved source'),
    body = boardBody({ kind: 'item', id: item.id });
  const { board } = (await (await createTestBoard(owner, body)).json()) as BoardResult;
  expect(
    (await archiveAction(list.id, owner, { action: 'move', itemIds: [item.id], destinationId: other.id }))
      .status,
  ).toBe(200);
  let view = ((await call(`/boards/${board.id}`, owner).then((r) => r.json())) as BoardResult).board;
  expect(view.sources[0].listId).toBe(other.id);
  await call(`/items/${item.id}`, owner, 'DELETE');
  view = ((await call(`/boards/${board.id}`, owner).then((r) => r.json())) as BoardResult).board;
  expect(view.sources).toEqual([]);
  expect(view.entries).toEqual(body.entries);
  expect(
    (
      await call(`/boards/${board.id}`, owner, 'PUT', {
        board: { ...body, introduction: 'Still editable' },
        expectedRevision: 0,
      })
    ).status,
  ).toBe(200);
  expect((await createTestBoard(owner, body)).status).toBe(409);
  const altered = { ...body, entries: [{ ...body.entries[0], id: crypto.randomUUID() }] };
  expect(
    (await call(`/boards/${board.id}`, owner, 'PUT', { board: altered, expectedRevision: 1 })).status,
  ).toBe(409);
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'item', id: item.id }] })).status,
  ).toBe(200);
  expect(
    ((await call(`/boards/${board.id}`, owner).then((r) => r.json())) as BoardResult).board.sources[0].id,
  ).toBe(item.id);
});

test('version six backup remaps boards and row identities and preserves missing-source text and old files', async () => {
  const owner = 'boardbackup',
    list = await archiveCollection(owner, 'Board originals'),
    item = await archiveItem(owner, list.id, 'Linked source'),
    missing = await archiveItem(owner, list.id, 'Unavailable'),
    body = boardBody({ kind: 'item', id: item.id });
  body.entries.push({
    ...body.entries[0],
    id: crypto.randomUUID(),
    name: 'Missing but entered',
    reference: { kind: 'item', id: missing.id },
  });
  const { board } = (await (await createTestBoard(owner, body)).json()) as BoardResult;
  await call(`/items/${missing.id}`, owner, 'DELETE');
  const backup = (await call('/export/records', owner).then((r) => r.json())) as ArchiveFile;
  expect(backup.schemaVersion).toBe(11);
  expect(archiveFile.safeParse(backup).success).toBe(true);
  expect(backup.boards[0].entries[1]).toMatchObject({
    reference: null,
    referenceMissing: true,
    name: 'Missing but entered',
  });
  const old = { ...backup, schemaVersion: 5, boards: undefined };
  expect(archiveFile.parse(old).boards).toEqual([]);
  const invalid = structuredClone(backup);
  invalid.boards[0].entries[0].reference!.id = crypto.randomUUID();
  expect(archiveFile.safeParse(invalid).success).toBe(false);
  const key = crypto.randomUUID();
  expect((await restoreWithTemplates('boardrestored', backup, key)).status).toBe(201);
  expect((await restoreWithTemplates('boardrestored', backup, key)).status).toBe(201);
  const round = (await call('/export/records', 'boardrestored').then((r) => r.json())) as ArchiveFile;
  expect(round.boards).toHaveLength(1);
  expect(round.boards[0].id).not.toBe(board.id);
  expect(round.boards[0].entries[0].id).not.toBe(body.entries[0].id);
  expect(round.boards[0].entries[0].reference?.id).toBe(round.items[0].id);
  expect(round.boards[0].revision).toBe(0);
  expect(round.boards[0].entries[1]).toMatchObject({ reference: null, referenceMissing: true });
  expect(
    (
      await app.request(
        'https://worth.test/api/data',
        {
          method: 'DELETE',
          headers: {
            Cookie: 'preview_user=boardrestored',
            Origin: 'https://worth.test',
            'X-Worth-Confirmation': 'delete-all-worth-data',
          },
        },
        platform.env,
        platform.ctx,
      )
    ).status,
  ).toBe(204);
  expect(await call('/boards', 'boardrestored').then((r) => r.json())).toEqual({ boards: [] });
});

test('board restore capacity rolls back every record and can retry the same receipt after space is freed', async () => {
  const owner = 'boardcapacity',
    db = platform.env.DB,
    body = boardBody(),
    now = Date.now();
  const ids = Array.from({ length: 96 }, () => crypto.randomUUID());
  await db.batch(
    ids.map((id) =>
      db
        .prepare(
          'INSERT INTO memory_boards(id,owner_id,body_json,revision,create_hash,created_at,updated_at) VALUES(?,?,?,0,?,?,?)',
        )
        .bind(id, owner, JSON.stringify(body), 'capacity', now, now),
    ),
  );
  const source = 'boardcapacitysource';
  for (let i = 0; i < 5; i++)
    expect((await createTestBoard(source, { ...body, name: `Restore ${i}` })).status).toBe(201);
  await archiveCollection(source, 'Atomic collection');
  const file = (await call('/export/records', source).then((r) => r.json())) as ArchiveFile,
    key = crypto.randomUUID();
  expect((await restoreWithTemplates(owner, file, key)).status).toBe(409);
  expect(((await call('/lists', owner).then((r) => r.json())) as { lists: unknown[] }).lists).toHaveLength(0);
  expect(((await call('/boards', owner).then((r) => r.json())) as { boards: unknown[] }).boards).toHaveLength(
    96,
  );
  await call(`/boards/${ids[0]}`, owner, 'DELETE', { expectedRevision: 0 });
  expect((await restoreWithTemplates(owner, file, key)).status).toBe(201);
  expect((await restoreWithTemplates(owner, file, key)).status).toBe(201);
  expect(((await call('/boards', owner).then((r) => r.json())) as { boards: unknown[] }).boards).toHaveLength(
    100,
  );
  expect((await createTestBoard(owner, body)).status).toBe(409);
});

test('board source ownership is rechecked inside the transaction and large Unicode drafts fit the bounded request', async () => {
  const owner = 'boardrace',
    list = await archiveCollection(owner, 'Race'),
    item = await archiveItem(owner, list.id, 'Source'),
    db = platform.env.DB;
  let raced = false;
  const wrapped = new Proxy(db, {
    get(target, key) {
      if (key === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          raced = true;
          await target.prepare('UPDATE items SET trashed_at=1 WHERE id=?').bind(item.id).run();
          return target.batch(statements);
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const body = boardBody({ kind: 'item', id: item.id });
  expect((await createTestBoard(owner, body, crypto.randomUUID(), wrapped)).status).toBe(409);
  expect(raced).toBe(true);
  expect(await call('/boards', owner).then((r) => r.json())).toEqual({ boards: [] });
  const wide = {
    ...boardBody(),
    name: '界'.repeat(80),
    introduction: '界'.repeat(2000),
    entries: Array.from({ length: 40 }, () => ({
      ...boardBody().entries[0],
      name: '界'.repeat(120),
      note: '界'.repeat(1000),
      location: '界'.repeat(240),
    })),
  };
  expect((await createTestBoard(owner, wide)).status).toBe(201);
});

test('client-chosen board and gallery identities cannot collide with other backup records', async () => {
  const owner = 'boardidentities',
    list = await archiveCollection(owner, 'Identity'),
    item = await archiveItem(owner, list.id, 'Kept');
  expect((await createTestBoard(owner, boardBody(), list.id)).status).toBe(409);
  expect((await createTestBoard(owner, boardBody(), item.id)).status).toBe(409);
  expect((await galleryUpload(owner, 'items', item.id, list.id, 0)).status).toBe(409);
  expect((await galleryUpload(owner, 'items', item.id, item.id, 0)).status).toBe(409);
  const id = crypto.randomUUID();
  expect((await galleryUpload(owner, 'items', item.id, id, 0)).status).toBe(200);
  expect((await createTestBoard(owner, boardBody(), id)).status).toBe(409);
  expect(archiveFile.safeParse(await call('/export/records', owner).then((r) => r.json())).success).toBe(
    true,
  );
});

// Add receiptInput, emptyReceipt, receiptLineSuggestions, receiptDigest imports from shared/receipts.
function receiptBodyForTest() {
  return receiptInput.parse({
    ...emptyReceipt().current,
    name: 'Reviewed receipt',
    day: '2026-10-01',
    lines: receiptLineSuggestions('Coffee 4.00\nA book 18.00'),
  });
}
async function receiptPost(
  owner: string,
  input: unknown,
  key: string = crypto.randomUUID(),
  file: File | null = null,
  db = platform.env.DB,
) {
  const form = new FormData();
  form.set('receipt', JSON.stringify(input));
  if (file) form.set('attachment', file);
  return app.request(
    'https://worth.test/api/receipts',
    {
      method: 'POST',
      headers: { Cookie: `preview_user=${owner}`, Origin: 'https://worth.test', 'Idempotency-Key': key },
      body: form,
    },
    { ...platform.env, DB: db },
    platform.ctx,
  );
}
const receiptTestImage = () =>
  new File(
    [
      Uint8Array.from(
        atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD/UAAAAASUVORK5CYII='),
        (c) => c.charCodeAt(0),
      ),
    ],
    'reviewed.png',
    { type: 'image/png' },
  );
type ReceiptResult = { receipt: import('../src/shared/receipts').ReceiptView };

test('receipt reviews atomically link existing records and create only explicitly named unranked records, with exact concurrent retries', async () => {
  const owner = 'receiptowner',
    list = await archiveCollection(owner, 'Kept'),
    existing = await archiveItem(owner, list.id, 'Existing', {
      decision: 'meh',
      note: 'PRIVATE source note',
    }),
    input = receiptBodyForTest(),
    created = crypto.randomUUID(),
    key = crypto.randomUUID(),
    file = receiptTestImage();
  input.lines[0].mapping = { mode: 'existing', itemId: existing.id };
  input.lines[0].amount = '$4.00 as written';
  input.lines[1].mapping = {
    mode: 'create',
    itemId: created,
    listId: list.id,
    title: 'My entered book name',
  };
  input.attachment = { contentType: 'image/png', digest: await receiptDigest(file), available: true };
  const responses = await Promise.all([
    receiptPost(owner, input, key, file),
    receiptPost(owner, input, key, file),
  ]);
  expect(responses.map((r) => r.status)).toEqual([201, 201]);
  const { receipt } = (await responses[0].json()) as ReceiptResult;
  expect(receipt.id).toBe(key);
  expect(receipt.sources).toHaveLength(2);
  expect(JSON.stringify(receipt.sources)).not.toContain('PRIVATE source note');
  expect(receipt.lines[0].amount).toBe('$4.00 as written');
  const item = ((await call(`/items/${created}`, owner).then((r) => r.json())) as { item: Item }).item;
  expect(item).toMatchObject({
    title: 'My entered book name',
    decision: null,
    note: '',
    type: '',
    hasPhoto: false,
  });
  expect(
    ((await call(`/lists/${list.id}`, owner).then((r) => r.json())) as { list: ListDetail }).list.rankedIds,
  ).toEqual([]);
  expect(
    ((await call(`/items/${existing.id}`, owner).then((r) => r.json())) as { item: Item }).item,
  ).toMatchObject({ decision: 'meh', note: 'PRIVATE source note' });
  const attachment = await call(`/receipts/${key}/attachment`, owner);
  expect(attachment.status).toBe(200);
  expect(new Uint8Array(await attachment.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()));
  expect((await receiptPost(owner, { ...input, name: 'Changed metadata' }, key, file)).status).toBe(409);
  expect((await receiptPost('receiptother', input, key, file)).status).toBe(409);
  expect((await call(`/receipts/${key}`, 'receiptother')).status).toBe(404);
  expect((await call(`/receipts/${key}/attachment`, 'receiptother')).status).toBe(404);
  expect(await call('/receipts', 'receiptother').then((r) => r.json())).toEqual({ receipts: [] });
  expect((await call(`/receipts/${key}`, owner, 'DELETE')).status).toBe(204);
  expect((await call(`/receipts/${key}`, owner, 'DELETE')).status).toBe(204);
  expect((await receiptPost(owner, input, key, file)).status).toBe(410);
  expect((await call(`/items/${created}`, owner)).status).toBe(200);
  expect((await call(`/items/${existing.id}`, owner)).status).toBe(200);
});

test('receipt uploads reject unreviewed, changed, oversized and invalid image copies and unavailable record choices', async () => {
  const owner = 'receiptvalidation',
    other = await archiveCollection('receiptforeign', 'Foreign'),
    foreign = await archiveItem('receiptforeign', other.id, 'Foreign'),
    input = receiptBodyForTest(),
    file = receiptTestImage();
  expect((await receiptPost(owner, input, crypto.randomUUID(), file)).status).toBe(400);
  input.attachment = { contentType: 'image/png', digest: '0'.repeat(64), available: true };
  expect((await receiptPost(owner, input, crypto.randomUUID(), file)).status).toBe(400);
  input.attachment.digest = await receiptDigest(file);
  expect((await receiptPost(owner, input)).status).toBe(400);
  input.attachment.available = false;
  expect((await receiptPost(owner, input, crypto.randomUUID(), file)).status).toBe(400);
  input.attachment = null;
  input.lines[0].mapping = { mode: 'existing', itemId: foreign.id };
  expect((await receiptPost(owner, input)).status).toBe(409);
  input.lines[0].mapping = {
    mode: 'create',
    itemId: crypto.randomUUID(),
    listId: other.id,
    title: 'Wrong owner',
  };
  expect((await receiptPost(owner, input)).status).toBe(409);
  const own = await archiveCollection(owner, 'Own');
  input.lines[0].mapping = {
    mode: 'create',
    itemId: crypto.randomUUID(),
    listId: own.id,
    title: 'No inferred dates',
  };
  await call(`/lists/${own.id}`, owner, 'PATCH', { archived: true });
  expect((await receiptPost(owner, input)).status).toBe(409);
  const identity = receiptBodyForTest();
  expect((await receiptPost(owner, identity, own.id)).status).toBe(409);
  const key = crypto.randomUUID();
  identity.lines[0].mapping = {
    mode: 'create',
    itemId: key,
    listId: own.id,
    title: 'Duplicate cross-kind identity',
  };
  expect((await receiptPost(owner, identity, key)).status).toBe(409);
  const huge = new File([new Uint8Array(900001)], 'too-large.png', { type: 'image/png' }),
    big = receiptBodyForTest();
  big.attachment = { contentType: 'image/png', digest: await receiptDigest(huge), available: true };
  expect((await receiptPost(owner, big, crypto.randomUUID(), huge)).status).toBe(400);
  expect(await call('/receipts', owner).then((r) => r.json())).toEqual({ receipts: [] });
});

test('receipt source checks share the transaction with every created record and attachment', async () => {
  const owner = 'receiptrace',
    list = await archiveCollection(owner, 'Race'),
    existing = await archiveItem(owner, list.id, 'Existing'),
    input = receiptBodyForTest(),
    created = crypto.randomUUID(),
    db = platform.env.DB;
  input.lines[0].mapping = { mode: 'existing', itemId: existing.id };
  input.lines[1].mapping = { mode: 'create', itemId: created, listId: list.id, title: 'Must roll back' };
  let raced = false;
  const wrapped = new Proxy(db, {
    get(target, key) {
      if (key === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          if (!raced) {
            raced = true;
            await target.prepare('UPDATE items SET trashed_at=1 WHERE id=?').bind(existing.id).run();
          }
          return target.batch(statements);
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  expect((await receiptPost(owner, input, crypto.randomUUID(), null, wrapped)).status).toBe(409);
  expect(raced).toBe(true);
  expect(await db.prepare('SELECT id FROM items WHERE id=?').bind(created).first()).toBeNull();
  expect(await call('/receipts', owner).then((r) => r.json())).toEqual({ receipts: [] });
});

test('version seven receipt backups preserve exact attachments, creation provenance and moved or missing source text', async () => {
  const owner = 'receiptbackup',
    list = await archiveCollection(owner, 'Original destination'),
    target = await archiveCollection(owner, 'Current destination'),
    input = receiptBodyForTest(),
    created = crypto.randomUUID(),
    missing = await archiveItem(owner, list.id, 'Later unavailable'),
    file = receiptTestImage();
  input.lines[0].mapping = { mode: 'create', itemId: created, listId: list.id, title: 'Created from review' };
  input.lines[1].mapping = { mode: 'existing', itemId: missing.id };
  input.attachment = { contentType: 'image/png', digest: await receiptDigest(file), available: true };
  const { receipt } = (await (
    await receiptPost(owner, input, crypto.randomUUID(), file)
  ).json()) as ReceiptResult;
  await archiveAction(list.id, owner, { action: 'move', itemIds: [created], destinationId: target.id });
  await call(`/items/${created}`, owner, 'PATCH', { title: 'Renamed after the receipt review' });
  await call(`/items/${missing.id}`, owner, 'DELETE');
  await call(`/lists/${list.id}`, owner, 'DELETE');
  const backup = archiveFile.parse(await call('/export/backup', owner).then((r) => r.json()));
  expect(backup.schemaVersion).toBe(11);
  expect(backup.photos.filter((p) => p.kind === 'receipt')).toHaveLength(1);
  expect(backup.receipts[0].lines[0]).toMatchObject({
    createdHere: true,
    createdName: 'Created from review',
    mapping: { mode: 'existing', itemId: created },
  });
  expect(backup.receipts[0].lines[1]).toMatchObject({
    referenceMissing: true,
    mapping: { mode: 'none' },
    label: 'A book 18.00',
  });
  const key = crypto.randomUUID();
  expect((await restoreWithTemplates('receiptrestored', backup, key)).status).toBe(201);
  expect((await restoreWithTemplates('receiptrestored', backup, key)).status).toBe(201);
  const round = archiveFile.parse(await call('/export/backup', 'receiptrestored').then((r) => r.json()));
  expect(round.receipts).toHaveLength(1);
  expect(round.receipts[0].id).not.toBe(receipt.id);
  expect(round.receipts[0].lines[0].id).not.toBe(input.lines[0].id);
  expect(round.receipts[0].lines[0].mapping).toEqual({ mode: 'existing', itemId: round.items[0].id });
  expect(round.receipts[0].lines[0].createdHere).toBe(true);
  expect(round.receipts[0].lines[0].createdName).toBe('Created from review');
  expect(round.items[0].title).toBe('Renamed after the receipt review');
  expect(round.photos.find((p) => p.kind === 'receipt')?.data).toBe(
    backup.photos.find((p) => p.kind === 'receipt')?.data,
  );
  const records = archiveFile.parse(await call('/export/records', owner).then((r) => r.json()));
  expect((await restoreWithTemplates('receipttextrestore', records)).status).toBe(201);
  const textOnly = archiveFile.parse(
    await call('/export/records', 'receipttextrestore').then((r) => r.json()),
  );
  expect(textOnly.receipts[0].attachment?.available).toBe(false);
  expect(textOnly.receipts[0].lines[1].referenceMissing).toBe(true);
  expect((await call(`/receipts/${textOnly.receipts[0].id}/attachment`, 'receipttextrestore')).status).toBe(
    404,
  );
  const old = { ...records, schemaVersion: 6, receipts: undefined };
  expect(archiveFile.parse(old).receipts).toEqual([]);
  expect(archiveFile.safeParse({ ...records, schemaVersion: 6 }).success).toBe(false);
});

test('receipt capacity rolls back a whole restore and its receipt, allowing the same retry after removal', async () => {
  const owner = 'receiptcapacity',
    db = platform.env.DB,
    input = receiptBodyForTest(),
    ids = Array.from({ length: 96 }, () => crypto.randomUUID());
  await db.batch(
    ids.map((id) =>
      db
        .prepare('INSERT INTO receipts(id,owner_id,body_json,creation_hash,created_at) VALUES(?,?,?,?,1)')
        .bind(id, owner, JSON.stringify(input), 'capacity'),
    ),
  );
  const source = 'receiptcapacitysource';
  for (let i = 0; i < 5; i++)
    expect((await receiptPost(source, { ...input, name: `Copy ${i}` })).status).toBe(201);
  await archiveCollection(source, 'Atomic collection');
  const file = archiveFile.parse(await call('/export/records', source).then((r) => r.json())),
    key = crypto.randomUUID();
  expect((await restoreWithTemplates(owner, file, key)).status).toBe(409);
  expect(((await call('/lists', owner).then((r) => r.json())) as { lists: unknown[] }).lists).toHaveLength(0);
  await call(`/receipts/${ids[0]}`, owner, 'DELETE');
  expect((await restoreWithTemplates(owner, file, key)).status).toBe(201);
  expect((await restoreWithTemplates(owner, file, key)).status).toBe(201);
  expect(
    ((await call('/receipts', owner).then((r) => r.json())) as { receipts: unknown[] }).receipts,
  ).toHaveLength(100);
  expect(
    (
      await app.request(
        'https://worth.test/api/data',
        {
          method: 'DELETE',
          headers: {
            Cookie: `preview_user=${owner}`,
            Origin: 'https://worth.test',
            'X-Worth-Confirmation': 'delete-all-worth-data',
          },
        },
        platform.env,
        platform.ctx,
      )
    ).status,
  ).toBe(204);
  expect(await call('/receipts', owner).then((r) => r.json())).toEqual({ receipts: [] });
});

async function planCreate(path: string, owner: string, body: unknown, key: string = crypto.randomUUID()) {
  return app.request(
    `https://worth.test/api${path}`,
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    },
    platform.env,
    platform.ctx,
  );
}
async function capsuleSource(
  owner: string,
  kind: 'item' | 'log',
  id: string,
  fields: string[] = kind === 'item' ? ['type', 'decision', 'rank', 'dates'] : ['dates', 'results'],
  photoIds: string[] = [],
) {
  const response = await call('/capsules/source-preview', owner, 'POST', { kind, id, fields, photoIds });
  expect(response.status).toBe(200);
  return ((await response.json()) as { preview: import('../src/shared/record-snapshots').SourcePreview })
    .preview;
}
function capsuleRequest(
  previews: import('../src/shared/record-snapshots').SourcePreview[] = [],
  opensAt = Date.parse('2099-01-01T00:00:00Z'),
) {
  return {
    name: 'For a later day',
    message: 'PRIVATE CAPSULE LETTER',
    opening: { day: new Date(opensAt).toISOString().slice(0, 10), zone: 'UTC', opensAt },
    sources: previews.map((preview) => ({
      id: crypto.randomUUID(),
      selection: preview.selection,
      hash: preview.hash,
    })),
  };
}

test('capsules keep closed contents and photos private until an explicit server-clock opening', async () => {
  const owner = 'capsuleowner',
    list = await archiveCollection(owner, 'A few things'),
    item = await archiveItem(owner, list.id, 'PRIVATE SNAPSHOT TITLE', {
      note: 'PRIVATE SNAPSHOT NOTE',
      decision: null,
    });
  const preview = await capsuleSource(owner, 'item', item.id, ['decision', 'rank', 'note']);
  const input = capsuleRequest([preview]),
    key = crypto.randomUUID();
  const created = await planCreate('/capsules', owner, input, key);
  expect(created.status).toBe(201);
  const view = (await created.json()) as import('../src/shared/capsules').CapsuleView;
  expect(view.capsule).toBeNull();
  expect(view.current).toEqual([]);
  expect(view.summary.openedAt).toBeNull();
  expect(JSON.stringify(view)).not.toMatch(/PRIVATE CAPSULE|PRIVATE SNAPSHOT/);
  expect(JSON.stringify(await (await call('/capsules', owner)).json())).not.toMatch(
    /PRIVATE CAPSULE|PRIVATE SNAPSHOT/,
  );
  expect((await call(`/capsules/${key}`, 'capsulestranger')).status).toBe(404);
  expect((await call(`/capsules/${key}/current`, owner)).status).toBe(409);
  expect(
    (await call(`/capsules/${key}/open`, owner, 'POST', { now: Date.parse('2100-01-01T00:00:00Z') })).status,
  ).toBe(409);
  expect((await call(`/capsules/${key}/check`, owner, 'POST', input)).status).toBe(200);
  expect(
    (await call(`/capsules/${key}/check`, owner, 'POST', { ...input, message: 'A different pending body' }))
      .status,
  ).toBe(409);
  const backup = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(backup.schemaVersion).toBe(11);
  expect(backup.capsules[0].message).toBe(input.message);
  expect(backup.capsules[0].openedAt).toBeNull();
  await call(`/items/${item.id}`, owner, 'PATCH', {
    note: 'CURRENT NOTE',
    title: 'CURRENT TITLE',
    decision: 'meh',
  });
  const clock = vi.spyOn(Date, 'now').mockReturnValue(input.opening.opensAt + 1000);
  try {
    const opened = await call(`/capsules/${key}/open`, owner, 'POST');
    expect(opened.status).toBe(200);
    const result = (await opened.json()) as import('../src/shared/capsules').CapsuleView;
    expect(result.capsule?.entries[0].data).toEqual({
      title: 'PRIVATE SNAPSHOT TITLE',
      decision: null,
      rank: null,
      note: 'PRIVATE SNAPSHOT NOTE',
    });
    expect(result.capsule?.message).toBe(input.message);
    const firstOpened = result.capsule!.openedAt;
    clock.mockReturnValue(input.opening.opensAt + 2000);
    expect(
      (
        (await (
          await call(`/capsules/${key}/open`, owner, 'POST')
        ).json()) as import('../src/shared/capsules').CapsuleView
      ).capsule!.openedAt,
    ).toBe(firstOpened);
    const current = (
      (await (await call(`/capsules/${key}/current`, owner)).json()) as {
        current: import('../src/shared/capsules').CapsuleCurrent[];
      }
    ).current[0];
    expect(current.data).toEqual({
      title: 'CURRENT TITLE',
      decision: 'meh',
      rank: null,
      note: 'CURRENT NOTE',
    });
    expect((await planCreate('/capsules', owner, input, key)).status).toBe(201);
  } finally {
    clock.mockRestore();
  }
  expect((await call(`/capsules/${key}`, owner, 'DELETE')).status).toBe(204);
  expect((await planCreate('/capsules', owner, input, key)).status).toBe(410);
  expect((await call(`/capsules/${key}/check`, owner, 'POST', input)).status).toBe(410);
  expect(
    ((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items[0].title,
  ).toBe('CURRENT TITLE');
});

test('capsules refuse stale reviews and source changes inside the creation transaction', async () => {
  const owner = 'capsulerace',
    list = await archiveCollection(owner, 'Sources'),
    item = await archiveItem(owner, list.id, 'Reviewed title', { note: 'Reviewed note' });
  const preview = await capsuleSource(owner, 'item', item.id, ['note']);
  await call(`/items/${item.id}`, owner, 'PATCH', { note: 'Changed before create' });
  const staleKey = crypto.randomUUID();
  expect((await planCreate('/capsules', owner, capsuleRequest([preview]), staleKey)).status).toBe(409);
  expect(
    await platform.env.DB.prepare('SELECT id FROM time_capsules WHERE id=?').bind(staleKey).first(),
  ).toBeNull();
  const current = await capsuleSource(owner, 'item', item.id, ['note']),
    input = capsuleRequest([current]),
    key = crypto.randomUUID(),
    db = platform.env.DB;
  let raced = false,
    batches = 0;
  const wrapped = new Proxy(db, {
    get(target, property) {
      if (property === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          // Canonical preparation itself reads a batch; inject only immediately before the write.
          if (++batches === 2) {
            raced = true;
            await target
              .prepare('UPDATE items SET note=? WHERE id=?')
              .bind('Changed during creation', item.id)
              .run();
          }
          return target.batch(statements);
        };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const response = await app.request(
    'https://worth.test/api/capsules',
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(input),
    },
    { ...platform.env, DB: wrapped },
    platform.ctx,
  );
  expect(raced).toBe(true);
  expect(response.status).toBe(409);
  expect(await db.prepare('SELECT id FROM time_capsules WHERE id=?').bind(key).first()).toBeNull();
  expect(
    (await call('/capsules/source-preview', 'othercapsuleowner', 'POST', preview.selection)).status,
  ).toBe(404);
});

test('capsules retain exact copied photos after original removal and restore independent images with fresh IDs', async () => {
  const owner = 'capsulephotos',
    list = await archiveCollection(owner, 'Photo memories'),
    item = await archiveItem(owner, list.id, 'The original record'),
    assetId = crypto.randomUUID();
  const bytes = Uint8Array.from(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pJ8AAAAASUVORK5CYII=',
      'base64',
    ),
  );
  const uploaded = await galleryUpload(owner, 'items', item.id, assetId, 0, bytes);
  expect(uploaded.status).toBe(200);
  const arrow = {
    id: crypto.randomUUID(),
    fromX: 0.1,
    fromY: 0.2,
    toX: 0.8,
    toY: 0.7,
    label: 'The small detail',
  };
  expect(
    (
      await call(`/items/${item.id}/photos`, owner, 'PUT', {
        expectedRevision: 1,
        coverId: assetId,
        entries: [{ id: assetId, caption: 'Caption at capture', arrows: [arrow] }],
      })
    ).status,
  ).toBe(200);
  const preview = await capsuleSource(owner, 'item', item.id, [], [assetId]),
    input = capsuleRequest([preview], Date.parse('2020-01-01T00:00:00Z')),
    key = crypto.randomUUID();
  expect((await planCreate('/capsules', owner, input, key)).status).toBe(201);
  const row = await platform.env.DB.prepare('SELECT body_json FROM time_capsules WHERE id=?')
      .bind(key)
      .first<{ body_json: string }>(),
    body = JSON.parse(row!.body_json) as import('../src/shared/capsules').SavedCapsule,
    photo = body.entries[0].photos[0];
  expect(photo.id).not.toBe(assetId);
  expect(photo.arrows[0].id).not.toBe(arrow.id);
  expect(photo.arrows[0]).toMatchObject({ fromX: 0.1, fromY: 0.2, toX: 0.8, toY: 0.7, label: arrow.label });
  expect((await call(`/capsules/${key}/photos/${photo.id}`, owner)).status).toBe(404);
  const backup = archiveFile.parse(await (await call('/export/backup', owner)).json());
  expect(backup.capsules[0].openedAt).toBeNull();
  expect(backup.photos.filter((row) => row.kind === 'capsule')).toHaveLength(1);
  expect(
    (await call(`/items/${item.id}/photos/${assetId}`, owner, 'DELETE', { expectedRevision: 2 })).status,
  ).toBe(200);
  expect((await call(`/capsules/${key}/open`, owner, 'POST')).status).toBe(200);
  const image = await call(`/capsules/${key}/photos/${photo.id}`, owner);
  expect(image.status).toBe(200);
  expect(new Uint8Array(await image.arrayBuffer())).toEqual(bytes);
  expect(image.headers.get('cache-control')).toContain('no-store');
  expect((await call(`/capsules/${key}/photos/${photo.id}`, 'capsulephotoother')).status).toBe(404);
  const comparison = (await (await call(`/capsules/${key}/current`, owner)).json()) as {
    current: import('../src/shared/capsules').CapsuleCurrent[];
  };
  expect(comparison.current[0].available).toBe(true);
  expect(comparison.current[0].photos[0].available).toBe(false);
  const target = 'capsulephotorestored';
  expect((await planCreate('/import', target, backup)).status).toBe(201);
  const restored = archiveFile.parse(await (await call('/export/records', target)).json()),
    copy = restored.capsules[0],
    copied = copy.entries[0].photos[0];
  expect(copy.id).not.toBe(key);
  expect(copy.entries[0].id).not.toBe(body.entries[0].id);
  expect(copy.entries[0].reference?.id).toBe(restored.items[0].id);
  expect(copied.id).not.toBe(photo.id);
  expect(copied.sourceAssetId).toBe(restored.photoAssets[0].id);
  expect(copied.arrows[0].id).not.toBe(photo.arrows[0].id);
  expect(copy.openedAt).toBeNull();
  expect(
    (
      (await (
        await call(`/capsules/${copy.id}`, target)
      ).json()) as import('../src/shared/capsules').CapsuleView
    ).capsule,
  ).toBeNull();
  await call(`/capsules/${copy.id}/open`, target, 'POST');
  expect(
    new Uint8Array(await (await call(`/capsules/${copy.id}/photos/${copied.id}`, target)).arrayBuffer()),
  ).toEqual(bytes);
  const recordsOnly = { ...backup, photosExcluded: true, photos: [] };
  expect((await planCreate('/import', 'capsulerecordsonly', recordsOnly)).status).toBe(201);
  const bare = archiveFile.parse(await (await call('/export/records', 'capsulerecordsonly')).json())
    .capsules[0];
  expect(bare.entries[0].photos[0].available).toBe(false);
  expect(bare.entries[0].photos[0].caption).toBe('Caption at capture');
  await call(`/capsules/${bare.id}/open`, 'capsulerecordsonly', 'POST');
  expect(
    (await call(`/capsules/${bare.id}/photos/${bare.entries[0].photos[0].id}`, 'capsulerecordsonly')).status,
  ).toBe(404);
  const corrupted = {
    ...backup,
    photos: backup.photos.map((image) =>
      image.kind === 'capsule' ? { ...image, data: Buffer.from([...bytes, 1]).toString('base64') } : image,
    ),
  };
  expect((await planCreate('/import', 'capsulebadcopy', corrupted)).status).toBe(400);
  expect(
    await platform.env.DB.prepare('SELECT id FROM lists WHERE owner_id=?').bind('capsulebadcopy').first(),
  ).toBeNull();
  expect((await call(`/capsules/${key}`, owner, 'DELETE')).status).toBe(204);
  expect(
    await platform.env.DB.prepare('SELECT id FROM capsule_photos WHERE capsule_id=?').bind(key).first(),
  ).toBeNull();
  expect((await planCreate('/capsules', owner, input, key)).status).toBe(410);
});

test('capsule capacity is atomic and a failed restore rolls back all records and its retry receipt', async () => {
  const owner = 'capsulecapacity',
    ids: string[] = [];
  for (let index = 0; index < 24; index++) {
    const id = crypto.randomUUID();
    ids.push(id);
    expect(
      (await planCreate('/capsules', owner, { ...capsuleRequest(), name: `Capsule ${index}` }, id)).status,
    ).toBe(201);
  }
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    input = capsuleRequest();
  const simultaneous = await Promise.all([
    planCreate('/capsules', owner, input, a),
    planCreate('/capsules', owner, input, b),
  ]);
  expect(simultaneous.map((response) => response.status).sort()).toEqual([201, 409]);
  const failed = simultaneous[0].status === 409 ? a : b;
  expect(
    await platform.env.DB.prepare('SELECT id FROM time_capsules WHERE id=?').bind(failed).first(),
  ).toBeNull();
  const source = 'capsuleimportsource',
    list = await archiveCollection(source, 'Restore rollback');
  await archiveItem(source, list.id, 'Must not partially restore');
  expect((await planCreate('/capsules', source, capsuleRequest())).status).toBe(201);
  const backup = archiveFile.parse(await (await call('/export/records', source)).json()),
    key = crypto.randomUUID();
  expect((await planCreate('/import', owner, backup, key)).status).toBe(409);
  expect(
    await platform.env.DB.prepare('SELECT id FROM lists WHERE owner_id=?').bind(owner).first(),
  ).toBeNull();
  expect(
    await platform.env.DB.prepare('SELECT id FROM capture_operations WHERE id=?').bind(key).first(),
  ).toBeNull();
  expect((await call(`/capsules/${ids[0]}`, owner, 'DELETE')).status).toBe(204);
  expect((await planCreate('/import', owner, backup, key)).status).toBe(201);
  expect((await planCreate('/import', owner, backup, key)).status).toBe(201);
  expect(((await (await call('/capsules', owner)).json()) as { capsules: unknown[] }).capsules).toHaveLength(
    25,
  );
  expect(
    (
      await app.request(
        'https://worth.test/api/data',
        {
          method: 'DELETE',
          headers: {
            Cookie: `preview_user=${owner}`,
            Origin: 'https://worth.test',
            'X-Worth-Confirmation': 'delete-all-worth-data',
          },
        },
        platform.env,
        platform.ctx,
      )
    ).status,
  ).toBe(204);
  expect(
    await platform.env.DB.prepare('SELECT id FROM time_capsules WHERE owner_id=?').bind(owner).first(),
  ).toBeNull();
  expect(
    await platform.env.DB.prepare('SELECT id FROM capsule_photos WHERE owner_id=?').bind(owner).first(),
  ).toBeNull();
  expect(((await (await call('/capsules', source)).json()) as { capsules: unknown[] }).capsules).toHaveLength(
    1,
  );
});

test('capsules compare the original identity after moves, keep call and rank independent, and preserve missing sources', async () => {
  const owner = 'capsulelinks',
    list = await archiveCollection(owner, 'Original collection'),
    destination = await archiveCollection(owner, 'Destination'),
    item = await archiveItem(owner, list.id, 'Coffee', { decision: null });
  expect(
    (await call(`/lists/${list.id}/rank`, owner, 'PUT', { itemIds: [item.id], expectedRevision: 0 })).status,
  ).toBe(200);
  const preview = await capsuleSource(owner, 'item', item.id, ['decision', 'rank']);
  expect(preview.data).toEqual({ title: 'Coffee', decision: null, rank: 1 });
  const input = capsuleRequest([preview], Date.parse('2020-01-01T00:00:00Z')),
    key = crypto.randomUUID();
  expect((await planCreate('/capsules', owner, input, key)).status).toBe(201);
  expect(
    (
      await archiveAction(list.id, owner, {
        action: 'move',
        itemIds: [item.id],
        destinationId: destination.id,
      })
    ).status,
  ).toBe(200);
  await call(`/items/${item.id}`, owner, 'PATCH', { decision: 'meh' });
  await call(`/capsules/${key}/open`, owner, 'POST');
  const frozen = (
    (await (await call(`/capsules/${key}`, owner)).json()) as import('../src/shared/capsules').CapsuleView
  ).capsule!;
  expect(frozen.entries[0].listName).toBe('Original collection');
  expect(frozen.entries[0].data.decision).toBeNull();
  expect(frozen.entries[0].data.rank).toBe(1);
  const current = (
    (await (await call(`/capsules/${key}/current`, owner)).json()) as {
      current: import('../src/shared/capsules').CapsuleCurrent[];
    }
  ).current[0];
  expect(current.available).toBe(true);
  expect(current.listName).toBe('Destination');
  expect(current.data?.rank).toBeNull();
  expect(current.data?.decision).toBe('meh');
  expect((await planCreate('/capsules', owner, capsuleRequest(), item.id)).status).toBe(409);
  await call(`/items/${item.id}`, owner, 'DELETE');
  const missing = (
    (await (await call(`/capsules/${key}/current`, owner)).json()) as {
      current: import('../src/shared/capsules').CapsuleCurrent[];
    }
  ).current[0];
  expect(missing.available).toBe(false);
  const exported = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(exported.capsules[0].entries[0].reference).toBeNull();
  expect(exported.capsules[0].entries[0].data.title).toBe('Coffee');
  const parent = await archiveItem(owner, destination.id, 'Visit name'),
    logResponse = await call(`/lists/${destination.id}/logs`, owner, 'POST', {
      itemId: parent.id,
      happenedOn: '2026-10-19',
    }),
    log = ((await logResponse.json()) as { log: Log }).log;
  const visit = await capsuleSource(owner, 'log', log.id, ['dates']);
  expect(visit.data.title).toBe('Visit name');
  await call(`/items/${parent.id}`, owner, 'PATCH', { title: 'Changed fallback name' });
  expect((await planCreate('/capsules', owner, capsuleRequest([visit]))).status).toBe(409);
});

async function spaceCreate(owner: string) {
  const r = await planCreate('/spaces', owner, { name: 'An evening' });
  expect(r.status).toBe(201);
  return (await r.json()) as import('../src/shared/private-spaces').SpaceView;
}
async function inviteMember(
  owner: string,
  spaceId: string,
  member: string,
  role: 'viewer' | 'editor' = 'editor',
) {
  const space = (await (
    await call(`/spaces/${spaceId}`, owner)
  ).json()) as import('../src/shared/private-spaces').SpaceView;
  const response = await planCreate(`/spaces/${spaceId}/invites`, owner, {
    email: `${member}@example.test`,
    role,
    expectedRevision: space.revision,
  });
  expect(response.status).toBe(201);
  const invite = (await response.json()) as { inviteId: string; link: string };
  const token = invite.link.split('#')[1];
  return { ...invite, token };
}
test('private spaces bind verified invitations, keep frozen granular copies and revoke access', async () => {
  const owner = 'spaceowner',
    member = 'spacemember',
    outsider = 'spaceoutsider',
    space = await spaceCreate(owner),
    invite = await inviteMember(owner, space.id, member);
  expect((await call(`/spaces/${space.id}`, member)).status).toBe(404);
  expect(
    (await call(`/spaces/invites/${invite.inviteId}/accept`, outsider, 'POST', { token: invite.token }))
      .status,
  ).toBe(404);
  const unverified = await app.request(
    `https://worth.test/api/spaces/invites/${invite.inviteId}/accept`,
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${member}`,
        'Content-Type': 'application/json',
        'x-test-unverified': '1',
      },
      body: JSON.stringify({ token: invite.token }),
    },
    platform.env,
    platform.ctx,
  );
  expect(unverified.status).toBe(403);
  const accepted = await call(`/spaces/invites/${invite.inviteId}/accept`, member, 'POST', {
    token: invite.token,
  });
  expect(accepted.status).toBe(200);
  const list = await archiveCollection(owner, 'Private coffee'),
    item = await archiveItem(owner, list.id, 'Espresso', { note: 'KEEP PRIVATE', decision: null });
  const selection = {
    kind: 'item' as const,
    id: item.id,
    fields: ['decision', 'rank'] as ('decision' | 'rank')[],
    photoIds: [],
  };
  const preview = await capsuleSource(owner, selection.kind, selection.id, selection.fields);
  let current = (await (
    await call(`/spaces/${space.id}`, owner)
  ).json()) as import('../src/shared/private-spaces').SpaceView;
  const input = { selection, hash: preview.hash, expectedRevision: current.revision },
    key = crypto.randomUUID();
  const posted = await planCreate(`/spaces/${space.id}/entries`, owner, input, key);
  expect(posted.status).toBe(201);
  const shared = (await (
    await call(`/spaces/${space.id}`, member)
  ).json()) as import('../src/shared/private-spaces').SpaceView;
  expect(JSON.stringify(shared)).not.toContain('KEEP PRIVATE');
  expect(shared.entries[0].data).toEqual({ title: 'Espresso', decision: null, rank: null });
  expect(JSON.stringify(shared)).not.toContain(item.id);
  await call(`/items/${item.id}`, owner, 'PATCH', { title: 'New name', note: 'Later private text' });
  expect((await planCreate(`/spaces/${space.id}/entries`, owner, input, key)).status).toBe(201);
  expect(
    ((await (await call(`/spaces/${space.id}`, member)).json()) as typeof shared).entries[0].data.title,
  ).toBe('Espresso');
  expect(
    (
      await call(`/spaces/${space.id}/note`, outsider, 'PUT', {
        note: 'bad',
        expectedRevision: shared.revision,
      })
    ).status,
  ).toBe(404);
  const note = await call(`/spaces/${space.id}/note`, member, 'PUT', {
    note: 'Our note',
    expectedRevision: shared.revision,
  });
  expect(note.status).toBe(200);
  expect(
    (
      await call(`/spaces/${space.id}/note`, owner, 'PUT', {
        note: 'stale',
        expectedRevision: shared.revision,
      })
    ).status,
  ).toBe(409);
  const copy = await planCreate(`/spaces/${space.id}/archive`, member, {});
  expect(copy.status).toBe(201);
  current = (await (await call(`/spaces/${space.id}`, owner)).json()) as typeof shared;
  expect(
    (
      await call(`/spaces/${space.id}/members/${invite.inviteId}`, owner, 'DELETE', {
        expectedRevision: current.revision,
      })
    ).status,
  ).toBe(200);
  expect((await call(`/spaces/${space.id}`, member)).status).toBe(404);
  expect(
    (
      await call(`/spaces/${space.id}/note`, member, 'PUT', {
        note: 'late',
        expectedRevision: current.revision + 1,
      })
    ).status,
  ).toBe(404);
  expect(
    (await call(`/spaces/invites/${invite.inviteId}/accept`, member, 'POST', { token: invite.token })).status,
  ).toBe(404);
  const archives = (await (await call('/spaces/archives', member)).json()) as {
    archives: import('../src/shared/private-spaces').SharedArchive[];
  };
  expect(archives.archives[0].note).toBe('Our note');
  expect(archives.archives[0].entries[0].data.title).toBe('Espresso');
});
test('two-person choices are private until both reveal and sealed choices cannot change', async () => {
  const owner = 'pairfirst',
    member = 'pairsecond',
    other = 'pairthird',
    space = await spaceCreate(owner);
  for (const who of [member, other]) {
    const invite = await inviteMember(owner, space.id, who);
    expect(
      (await call(`/spaces/invites/${invite.inviteId}/accept`, who, 'POST', { token: invite.token })).status,
    ).toBe(200);
  }
  const saved = (await (
    await call(`/spaces/${space.id}`, owner)
  ).json()) as import('../src/shared/private-spaces').SpaceView;
  const created = await planCreate(`/spaces/${space.id}/pairs`, owner, {
    title: 'Tonight',
    partnerId: member,
    options: ['Tea', 'Coffee'],
    expectedRevision: saved.revision,
  });
  expect(created.status).toBe(201);
  const pair = (await created.json()) as import('../src/shared/private-spaces').PairView;
  expect(
    (await call(`/pairs/${pair.id}/choice`, other, 'PUT', { choice: 0, expectedRevision: 0 })).status,
  ).toBe(404);
  expect(
    (await call(`/pairs/${pair.id}/choice`, owner, 'PUT', { choice: 0, expectedRevision: 0 })).status,
  ).toBe(200);
  let second = (await (await call(`/spaces/${space.id}/pairs`, member)).json()) as { pairs: (typeof pair)[] };
  expect(second.pairs[0]).toMatchObject({
    ownChoice: null,
    ownRevision: 0,
    partnerRevealed: false,
    result: null,
  });
  expect(
    (await call(`/pairs/${pair.id}/reveal`, owner, 'POST', { choice: 0, expectedRevision: 1 })).status,
  ).toBe(200);
  second = (await (await call(`/spaces/${space.id}/pairs`, member)).json()) as { pairs: (typeof pair)[] };
  expect(second.pairs[0].result).toBeNull();
  expect(second.pairs[0].ownChoice).toBeNull();
  const before = (await (await call('/export/records', member)).json()) as ArchiveFile;
  expect(before.sharedArchives.flatMap((s) => s.outcomes)).toEqual([]);
  expect(JSON.stringify(await (await call(`/spaces/${space.id}`, member)).json())).not.toContain('ownChoice');
  expect(
    (await call(`/pairs/${pair.id}/choice`, owner, 'PUT', { choice: 1, expectedRevision: 1 })).status,
  ).toBe(409);
  expect(
    (await call(`/pairs/${pair.id}/choice`, member, 'PUT', { choice: 1, expectedRevision: 0 })).status,
  ).toBe(200);
  expect(
    (await call(`/pairs/${pair.id}/reveal`, member, 'POST', { choice: 0, expectedRevision: 1 })).status,
  ).toBe(409);
  const revealed = await call(`/pairs/${pair.id}/reveal`, member, 'POST', { choice: 1, expectedRevision: 1 });
  expect(revealed.status).toBe(200);
  expect(((await revealed.json()) as typeof pair).result).toEqual([
    { name: owner, choice: 0 },
    { name: member, choice: 1 },
  ]);
  const backup = (await (await call('/export/records', member)).json()) as ArchiveFile;
  expect(archiveFile.safeParse(backup).success).toBe(true);
  expect(backup.sharedArchives[0].outcomes).toHaveLength(1);
  const restored = await restoreWithTemplates('pairrestore', backup);
  expect(restored.status).toBe(201);
  expect(((await (await call('/spaces', 'pairrestore')).json()) as { spaces: unknown[] }).spaces).toEqual([]);
  const archives = (await (await call('/spaces/archives', 'pairrestore')).json()) as {
    archives: import('../src/shared/private-spaces').SharedArchive[];
  };
  expect(archives.archives[0].id).not.toBe(backup.sharedArchives[0].id);
  expect(archives.archives[0].outcomes[0].result).toHaveLength(2);
});
test('viewer grants cannot edit and space removal or reset preserves only independent private copies', async () => {
  const owner = 'viewowner',
    member = 'viewmember',
    space = await spaceCreate(owner),
    invite = await inviteMember(owner, space.id, member, 'viewer');
  await call(`/spaces/invites/${invite.inviteId}/accept`, member, 'POST', { token: invite.token });
  let current = (await (
    await call(`/spaces/${space.id}`, member)
  ).json()) as import('../src/shared/private-spaces').SpaceView;
  expect(current.role).toBe('viewer');
  expect(
    (
      await call(`/spaces/${space.id}/note`, member, 'PUT', {
        note: 'no',
        expectedRevision: current.revision,
      })
    ).status,
  ).toBe(403);
  expect((await planCreate(`/spaces/${space.id}/archive`, member, {})).status).toBe(201);
  current = (await (await call(`/spaces/${space.id}`, owner)).json()) as typeof current;
  expect(
    (await call(`/spaces/${space.id}`, owner, 'DELETE', { expectedRevision: current.revision })).status,
  ).toBe(204);
  expect((await call(`/spaces/${space.id}`, member)).status).toBe(404);
  expect(
    ((await (await call('/spaces/archives', member)).json()) as { archives: unknown[] }).archives,
  ).toHaveLength(1);
  const reset = await app.request(
    'https://worth.test/api/data',
    {
      method: 'DELETE',
      headers: { Cookie: `preview_user=${owner}`, 'X-Worth-Confirmation': 'delete-all-worth-data' },
    },
    platform.env,
    platform.ctx,
  );
  expect(reset.status).toBe(204);
  expect(
    ((await (await call('/spaces/archives', member)).json()) as { archives: unknown[] }).archives,
  ).toHaveLength(1);
});

test('shared snapshot tombstones prevent resurrection and access is checked inside the write batch', async () => {
  const owner = 'spaceraceowner',
    member = 'spaceracemember',
    space = await spaceCreate(owner),
    invite = await inviteMember(owner, space.id, member);
  await call(`/spaces/invites/${invite.inviteId}/accept`, member, 'POST', { token: invite.token });
  const list = await archiveCollection(member, 'Member originals'),
    item = await archiveItem(member, list.id, 'Do not publish newer text', { note: 'Reviewed' }),
    preview = await capsuleSource(member, 'item', item.id, ['note']);
  let current = (await (
    await call(`/spaces/${space.id}`, member)
  ).json()) as import('../src/shared/private-spaces').SpaceView;
  const key = crypto.randomUUID(),
    input = { selection: preview.selection, hash: preview.hash, expectedRevision: current.revision };
  const posted = await planCreate(`/spaces/${space.id}/entries`, member, input, key);
  expect(posted.status).toBe(201);
  current = (await posted.json()) as typeof current;
  const entry = current.entries[0];
  expect(
    (
      await call(`/spaces/${space.id}/entries/${entry.id}`, member, 'DELETE', {
        expectedRevision: current.revision,
      })
    ).status,
  ).toBe(200);
  expect((await planCreate(`/spaces/${space.id}/entries`, member, input, key)).status).toBe(410);
  current = (await (await call(`/spaces/${space.id}`, member)).json()) as typeof current;
  let batches = 0,
    raced = false;
  const db = platform.env.DB,
    wrapped = new Proxy(db, {
      get(target, property) {
        if (property === 'batch')
          return async (statements: D1PreparedStatement[]) => {
            batches++;
            if (batches === 1 && !raced) {
              raced = true;
              await db
                .prepare('UPDATE space_members SET revoked_at=? WHERE id=?')
                .bind(Date.now(), invite.inviteId)
                .run();
            }
            return target.batch(statements);
          };
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  const response = await app.request(
    `https://worth.test/api/spaces/${space.id}/note`,
    {
      method: 'PUT',
      headers: { Cookie: `preview_user=${member}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'Must not save after revocation', expectedRevision: current.revision }),
    },
    { ...platform.env, DB: wrapped },
    platform.ctx,
  );
  expect(raced).toBe(true);
  expect(response.status).toBe(409);
  expect(
    (await db.prepare('SELECT note FROM private_spaces WHERE id=?').bind(space.id).first<{ note: string }>())!
      .note,
  ).toBe('');
});

test('revoked pair grants stay invalid after reinviting and private copies use distinct restore identities', async () => {
  const owner = 'rejoinowner',
    member = 'rejoinmember',
    space = await spaceCreate(owner);
  const invite = await inviteMember(owner, space.id, member);
  await call(`/spaces/invites/${invite.inviteId}/accept`, member, 'POST', { token: invite.token });
  let current = (await (
    await call(`/spaces/${space.id}`, owner)
  ).json()) as import('../src/shared/private-spaces').SpaceView;
  const pairResponse = await planCreate(`/spaces/${space.id}/pairs`, owner, {
    title: 'Before access ended',
    partnerId: member,
    options: ['One', 'Two'],
    expectedRevision: current.revision,
  });
  expect(pairResponse.status).toBe(201);
  const pair = (await pairResponse.json()) as import('../src/shared/private-spaces').PairView;
  current = (await (await call(`/spaces/${space.id}`, owner)).json()) as typeof current;
  await call(`/spaces/${space.id}/members/${invite.inviteId}`, owner, 'DELETE', {
    expectedRevision: current.revision,
  });
  const again = await inviteMember(owner, space.id, member);
  await call(`/spaces/invites/${again.inviteId}/accept`, member, 'POST', { token: again.token });
  expect(
    (await call(`/pairs/${pair.id}/choice`, member, 'PUT', { choice: 0, expectedRevision: 0 })).status,
  ).toBe(404);
  expect(
    ((await (await call(`/spaces/${space.id}/pairs`, member)).json()) as { pairs: unknown[] }).pairs,
  ).toEqual([]);
  const list = await archiveCollection(owner, 'Copy originals'),
    item = await archiveItem(owner, list.id, 'Keep this'),
    preview = await capsuleSource(owner, 'item', item.id, []);
  current = (await (await call(`/spaces/${space.id}`, owner)).json()) as typeof current;
  expect(
    (
      await planCreate(`/spaces/${space.id}/entries`, owner, {
        selection: preview.selection,
        hash: preview.hash,
        expectedRevision: current.revision,
      })
    ).status,
  ).toBe(201);
  for (let i = 0; i < 2; i++)
    expect((await planCreate(`/spaces/${space.id}/archive`, member, {})).status).toBe(201);
  const backup = (await (await call('/export/records', member)).json()) as ArchiveFile;
  expect(archiveFile.safeParse(backup).success).toBe(true);
  expect(new Set(backup.sharedArchives.flatMap((c) => c.entries.map((e) => e.id))).size).toBe(3);
});
test('a shared-copy capacity failure rolls back the entire restore and exact retry works after freeing space', async () => {
  const donor = 'sharedbackup',
    target = 'sharedfull',
    space = await spaceCreate(donor);
  const file = (await (await call('/export/records', donor)).json()) as ArchiveFile;
  const list = await archiveCollection(donor, 'Also restored');
  const fullFile = (await (await call('/export/records', donor)).json()) as ArchiveFile;
  expect(fullFile.lists[0].id).toBe(list.id);
  const db = platform.env.DB;
  await db.batch(
    Array.from({ length: 50 }, () => {
      const id = crypto.randomUUID();
      return db
        .prepare('INSERT INTO shared_archives(id,owner_id,body_json) VALUES(?,?,?)')
        .bind(id, target, JSON.stringify({ ...file.sharedArchives[0], id }));
    }),
  );
  const key = crypto.randomUUID();
  const failed = await restoreWithTemplates(target, fullFile, key);
  expect(failed.status).toBe(409);
  expect(((await (await call('/lists', target)).json()) as { lists: unknown[] }).lists).toEqual([]);
  await db
    .prepare('DELETE FROM shared_archives WHERE id=(SELECT id FROM shared_archives WHERE owner_id=? LIMIT 1)')
    .bind(target)
    .run();
  expect((await restoreWithTemplates(target, fullFile, key)).status).toBe(201);
  expect(((await (await call('/lists', target)).json()) as { lists: unknown[] }).lists).toHaveLength(1);
  expect(space.id).toBeTruthy();
});

async function offlineCopy(owner: string) {
  const response = await call('/offline/snapshot', owner);
  expect(response.status).toBe(200);
  return (await response.json()) as import('../src/shared/offline').OfflineSnapshot;
}
function offlineCapture(epoch: string, title = 'Offline picnic') {
  return {
    id: crypto.randomUUID(),
    epoch,
    kind: 'capture' as const,
    recordKind: null,
    recordId: null,
    title,
    note: 'A private pending note',
    expectedNote: null,
    expectedUpdatedAt: null,
  };
}
test('offline snapshots expose only owned text and exact capture retries cannot duplicate or cross accounts', async () => {
  const owner = 'offlinecapture',
    other = 'offlineother',
    list = await archiveCollection(owner, 'Offline collection'),
    item = await archiveItem(owner, list.id, 'Offline coffee', { note: 'Owned note', decision: null });
  await platform.env.DB.prepare('UPDATE lists SET ranked_ids=? WHERE id=?')
    .bind(JSON.stringify([item.id]), list.id)
    .run();
  const capsule = capsuleRequest([], Date.parse('2099-01-01T00:00:00Z'));
  expect((await planCreate('/capsules', owner, capsule)).status).toBe(201);
  const snapshot = await offlineCopy(owner);
  expect(snapshot.records).toMatchObject([{ id: item.id, note: 'Owned note', rank: 1, decision: null }]);
  expect(JSON.stringify(snapshot)).not.toContain('PRIVATE CAPSULE LETTER');
  expect(Object.keys(snapshot).sort()).toEqual(['epoch', 'lists', 'owner', 'records', 'savedAt']);
  expect((await offlineCopy(other)).records).toEqual([]);
  const op = offlineCapture(snapshot.epoch),
    responses = await Promise.all([
      call('/offline/sync', owner, 'POST', op),
      call('/offline/sync', owner, 'POST', op),
    ]);
  expect(responses.map((r) => r.status)).toEqual([200, 200]);
  expect(
    (await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM inbox_entries WHERE owner_id=?')
      .bind(owner)
      .first<{ n: number }>())!.n,
  ).toBe(1);
  expect((await call('/offline/sync', owner, 'POST', { ...op, note: 'Different request' })).status).toBe(409);
  const otherCopy = await offlineCopy(other);
  expect((await call('/offline/sync', other, 'POST', { ...op, epoch: otherCopy.epoch })).status).toBe(409);
  const mismatch = await app.request(
    'https://worth.test/api/offline/sync',
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        'X-Worth-Account': other,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(op),
    },
    platform.env,
    platform.ctx,
  );
  expect(mismatch.status).toBe(409);
  const receipt = await platform.env.DB.prepare('SELECT result_json FROM offline_operations WHERE id=?')
    .bind(op.id)
    .first<{ result_json: string }>();
  expect(receipt!.result_json).not.toContain(op.title);
  expect(receipt!.result_json).not.toContain(op.note);
});
test('offline note edits change only their note, reject stale text and keep known retries stable', async () => {
  const owner = 'offlinenote',
    list = await archiveCollection(owner, 'Note originals'),
    item = await archiveItem(owner, list.id, 'Original title', {
      type: 'Drink',
      note: 'Original note',
      decision: 'meh',
    }),
    snapshot = await offlineCopy(owner),
    record = snapshot.records[0];
  const op = {
    ...offlineCapture(snapshot.epoch),
    kind: 'note' as const,
    recordKind: 'item' as const,
    recordId: item.id,
    title: item.title,
    note: 'Changed offline',
    expectedNote: record.note,
    expectedUpdatedAt: record.updatedAt,
  };
  expect((await call('/offline/sync', owner, 'POST', op)).status).toBe(200);
  const saved = ((await (await call(`/lists/${list.id}/items`, owner)).json()) as { items: Item[] }).items[0];
  expect(saved).toMatchObject({ title: item.title, type: 'Drink', decision: 'meh', note: 'Changed offline' });
  expect(saved.updatedAt).toBeGreaterThan(item.updatedAt);
  expect((await call('/offline/sync', owner, 'POST', op)).status).toBe(200);
  expect(
    (
      await call('/offline/sync', owner, 'POST', {
        ...op,
        id: crypto.randomUUID(),
        note: 'Stale different note',
      })
    ).status,
  ).toBe(409);
});
test('offline source and reset guards run inside the same write batch, including known retries', async () => {
  const owner = 'offlinerace',
    list = await archiveCollection(owner, 'Race originals'),
    item = await archiveItem(owner, list.id, 'Before change', { note: 'Before' }),
    snapshot = await offlineCopy(owner),
    record = snapshot.records[0],
    db = platform.env.DB;
  async function racedRequest(
    op: import('../src/shared/offline').OfflineOperation,
    at: number,
    mutate: () => Promise<unknown>,
  ) {
    let batches = 0,
      raced = false;
    const wrapped = new Proxy(db, {
      get(target, property) {
        if (property === 'batch')
          return async (statements: D1PreparedStatement[]) => {
            batches++;
            if (batches === at) {
              raced = true;
              await mutate();
            }
            return target.batch(statements);
          };
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const r = await app.request(
      'https://worth.test/api/offline/sync',
      {
        method: 'POST',
        headers: { Cookie: `preview_user=${owner}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(op),
      },
      { ...platform.env, DB: wrapped },
      platform.ctx,
    );
    expect(raced).toBe(true);
    return r;
  }
  const noteOp = {
    ...offlineCapture(snapshot.epoch),
    kind: 'note' as const,
    recordKind: 'item' as const,
    recordId: item.id,
    title: item.title,
    note: 'Do not overwrite',
    expectedNote: record.note,
    expectedUpdatedAt: record.updatedAt,
  };
  expect(
    (
      await racedRequest(noteOp, 2, () =>
        db.prepare('UPDATE items SET note=? WHERE id=?').bind('Concurrent note', item.id).run(),
      )
    ).status,
  ).toBe(409);
  expect(
    (await db.prepare('SELECT note FROM items WHERE id=?').bind(item.id).first<{ note: string }>())!.note,
  ).toBe('Concurrent note');
  const capture = offlineCapture(snapshot.epoch);
  const failed = await racedRequest(capture, 2, () =>
    db.prepare('UPDATE offline_epochs SET epoch=? WHERE owner_id=?').bind(crypto.randomUUID(), owner).run(),
  );
  expect(failed.status).toBe(409);
  expect(await failed.json()).toMatchObject({ error: 'OFFLINE_RESET' });
  expect(await db.prepare('SELECT id FROM inbox_entries WHERE id=?').bind(capture.id).first()).toBeNull();
  const next = await offlineCopy(owner),
    known = offlineCapture(next.epoch);
  expect((await call('/offline/sync', owner, 'POST', known)).status).toBe(200);
  const oldRetry = await racedRequest(known, 1, () =>
    db.prepare('UPDATE offline_epochs SET epoch=? WHERE owner_id=?').bind(crypto.randomUUID(), owner).run(),
  );
  expect(oldRetry.status).toBe(409);
  expect(await oldRetry.json()).toMatchObject({ error: 'OFFLINE_RESET' });
  const current = await offlineCopy(owner),
    late = offlineCapture(current.epoch);
  const reset = await app.request(
    'https://worth.test/api/data',
    {
      method: 'DELETE',
      headers: { Cookie: `preview_user=${owner}`, 'X-Worth-Confirmation': 'delete-all-worth-data' },
    },
    platform.env,
    platform.ctx,
  );
  expect(reset.status).toBe(204);
  expect((await call('/offline/sync', owner, 'POST', late)).status).toBe(409);
  expect((await offlineCopy(owner)).records).toEqual([]);
  expect((await offlineCopy(owner)).epoch).not.toBe(current.epoch);
});
test('offline copies reject oversized archives without returning a partial snapshot', async () => {
  const owner = 'offlinebounds',
    list = await archiveCollection(owner, 'Many records');
  const ids = Array.from({ length: 2001 }, () => crypto.randomUUID());
  await platform.env.DB.prepare(
    "INSERT INTO items(id,list_id,owner_id,title,created_at,updated_at) SELECT value,?,?,'A saved name',1,1 FROM json_each(?)",
  )
    .bind(list.id, owner, JSON.stringify(ids))
    .run();
  const response = await call('/offline/snapshot', owner);
  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({ error: 'OFFLINE_TOO_LARGE' });
});

async function saveExperience(owner: string, listId: string, body: unknown, key = crypto.randomUUID()) {
  return app.request(
    `https://worth.test/api/lists/${listId}/experiences`,
    {
      method: 'POST',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    },
    platform.env,
    platform.ctx,
  );
}

test('experiences atomically create dated visits and retry without duplicate names or changed calls', async () => {
  const owner = 'experienced',
    list = await archiveCollection(owner, 'Places');
  const input = {
    itemId: null,
    title: 'Corner ramen',
    type: 'Ramen',
    happenedOn: '2026-09-15',
    note: 'Less salt next time',
    context: { location: 'Brooklyn', order: 'Miso', reaction: 'favorite' },
  };
  const key = crypto.randomUUID();
  const response = await saveExperience(owner, list.id, input, key);
  expect(response.status).toBe(201);
  const first = (await response.json()) as { item: Item; log: Log };
  expect(first.item.decision).toBeNull();
  expect(first.item.logCount).toBe(1);
  expect(first.log.context).toMatchObject({ order: 'Miso', reaction: 'favorite' });
  const retry = await saveExperience(owner, list.id, input, key);
  expect(await retry.json()).toEqual(first);
  expect((await saveExperience(owner, list.id, { ...input, note: 'Changed retry' }, key)).status).toBe(409);
  expect(
    ((await call(`/lists/${list.id}/items`, owner).then((r) => r.json())) as { items: Item[] }).items,
  ).toHaveLength(1);
  await call(`/items/${first.item.id}`, owner, 'PATCH', { decision: 'meh' });
  expect(
    (await saveExperience(owner, list.id, { ...input, itemId: first.item.id, happenedOn: '2026-10-15' }))
      .status,
  ).toBe(201);
  expect(
    ((await call(`/items/${first.item.id}`, owner).then((r) => r.json())) as { item: Item }).item.decision,
  ).toBe('meh');
  const other = await archiveCollection('foreignexperience', 'Other');
  expect(
    (await saveExperience('foreignexperience', other.id, { ...input, itemId: first.item.id })).status,
  ).toBe(404);
  expect((await saveExperience(owner, list.id, { ...input, happenedOn: '2026-02-30' })).status).toBe(400);
});

test('memory recall uses actual dates, literal search, pagination, archive scope and owner isolation', async () => {
  const owner = 'memories',
    list = await archiveCollection(owner, 'Cafés');
  const first = (await saveExperience(owner, list.id, {
    itemId: null,
    title: '100% café',
    type: 'Coffee',
    happenedOn: '2025-01-02',
    note: 'Old memory',
    context: { location: 'Brooklyn', order: 'Oat latte', reaction: 'favorite' },
  }).then((r) => r.json())) as { item: Item; log: Log };
  await call(`/items/${first.item.id}`, owner, 'PATCH', { note: 'Edited today' });
  const read = async (query: string, user = owner) =>
    (await call(`/memories?${query}`, user).then((r) => r.json())) as {
      total: number;
      nextOffset: number | null;
      records: { id: string; date: string; kind: string }[];
    };
  expect((await read('from=2025-01-01&to=2025-01-31&q=Brooklyn')).records[0]).toMatchObject({
    id: first.log.id,
    date: '2025-01-02',
    kind: 'visit',
  });
  expect((await read('q=%25')).total).toBe(1);
  expect((await read('q=%5F')).total).toBe(0);
  expect((await read('q=Oat')).total).toBe(1);
  expect((await read('from=2026-01-01')).total).toBe(0);
  expect((await read('mode=saved&type=Coffee')).total).toBe(1);
  const contextUpdate = await call(`/items/${first.item.id}`, owner, 'PATCH', {
    context: { labels: ['rainy day'], fields: [{ name: 'Brand', value: 'Harbor' }] },
    expectedContextRevision: first.item.contextRevision ?? 0,
  });
  expect(contextUpdate.status).toBe(200);
  for (const query of ['Coff', 'Harb', 'rainy']) {
    expect((await read(`mode=saved&q=${query}`)).total).toBe(1);
    expect((await read(`mode=saved&q=${query}`, 'foreignmemory')).total).toBe(0);
  }
  expect((await read('call=favorite')).total).toBe(1);
  expect((await read('call=meh')).total).toBe(0);
  expect((await read('mode=saved&call=favorite')).total).toBe(0);
  await call(`/items/${first.item.id}`, owner, 'PATCH', { decision: 'favorite' });
  expect((await read('mode=saved&call=favorite')).total).toBe(1);
  expect((await read('mode=saved&call=meh')).total).toBe(0);
  expect((await read('mode=saved&call=favorite', 'foreignmemory')).total).toBe(0);
  expect((await call('/memories?call=unknown', owner)).status).toBe(400);
  expect((await read('', 'foreignmemory')).total).toBe(0);
  expect((await call(`/memories?list=${list.id}`, 'foreignmemory')).status).toBe(404);
  expect((await call('/memories?from=2026-02-30', owner)).status).toBe(400);
  const now = Date.now();
  await platform.env.DB.batch(
    Array.from({ length: 51 }, (_, i) =>
      platform.env.DB.prepare(
        'INSERT INTO logs(id,list_id,item_id,owner_id,title,happened_on,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
      ).bind(crypto.randomUUID(), list.id, first.item.id, owner, '', '2025-01-03', now + i, now + i),
    ),
  );
  const page1 = await read('');
  const page2 = await read(`offset=${page1.nextOffset}`);
  expect(page1.total).toBe(52);
  expect(page1.records).toHaveLength(50);
  expect(page2.records).toHaveLength(2);
  expect(new Set([...page1.records, ...page2.records].map((r) => r.id)).size).toBe(52);
  await call(`/lists/${list.id}`, owner, 'PATCH', { archived: true });
  expect((await read('')).total).toBe(0);
  expect((await read('archived=1')).total).toBe(52);
  await call(`/items/${first.item.id}`, owner, 'DELETE');
  expect((await read('archived=1')).total).toBe(0);
});

test('preference evidence excludes unrated entries from denominators, counts labels and separates visit reactions', async () => {
  const owner = 'preferences',
    list = await archiveCollection(owner, 'Drinks');
  for (const decision of ['favorite', 'meh', null] as const)
    await archiveItem(owner, list.id, `Coffee ${decision}`, {
      type: 'Coffee',
      decision,
      context: itemContext.parse({ labels: ['comfort'] }),
    });
  const created = (await saveExperience(owner, list.id, {
    itemId: null,
    title: 'Cafe',
    type: 'Place',
    happenedOn: '2026-10-01',
    context: { reaction: 'favorite' },
  }).then((r) => r.json())) as { item: Item };
  await saveExperience(owner, list.id, {
    itemId: created.item.id,
    title: 'Cafe',
    happenedOn: '2026-10-02',
    context: { reaction: 'meh' },
  });
  await saveExperience(owner, list.id, {
    itemId: null,
    title: 'Name only',
    happenedOn: '2026-10-03',
    context: { reaction: 'favorite' },
  });
  const response = await call('/preferences', owner);
  expect(response.status).toBe(200);
  const data = (await response.json()) as {
    groups: {
      listId: string;
      kind: string;
      name: string;
      favorite: number;
      meh: number;
      notAgain: number;
      unrated: number;
    }[];
    returns: { visits: number; favorites: number }[];
  };
  for (const [kind, name] of [
    ['type', 'Coffee'],
    ['label', 'comfort'],
  ])
    expect(data.groups).toContainEqual(
      expect.objectContaining({ listId: list.id, kind, name, favorite: 1, meh: 1, notAgain: 0, unrated: 1 }),
    );
  expect(data.groups).toContainEqual(
    expect.objectContaining({
      listId: list.id,
      kind: 'type',
      basis: 'visits',
      name: 'Place',
      favorite: 1,
      meh: 1,
      notAgain: 0,
      unrated: 0,
    }),
  );
  expect(data.groups).toContainEqual(
    expect.objectContaining({
      listId: list.id,
      kind: 'collection',
      basis: 'visits',
      favorite: 2,
      meh: 1,
      notAgain: 0,
      unrated: 0,
    }),
  );
  expect(data.returns[0]).toMatchObject({ visits: 2, favorites: 1 });
  expect(
    ((await call('/preferences', 'foreignpreferences').then((r) => r.json())) as { groups: unknown[] })
      .groups,
  ).toEqual([]);
});

test('old favorites resurface only with explicit past visits and merged visits remain attributable', async () => {
  const owner = 'rediscovery',
    list = await archiveCollection(owner, 'Places');
  const old = (await saveExperience(owner, list.id, {
    itemId: null,
    title: 'Old cafe',
    happenedOn: '2020-01-01',
  }).then((r) => r.json())) as { item: Item; log: Log };
  const target = await archiveItem(owner, list.id, 'Cafe', { decision: 'favorite' });
  await archiveItem(owner, list.id, 'Never visited', { decision: 'favorite' });
  expect(
    (
      await archiveAction(list.id, owner, {
        action: 'merge',
        targetId: target.id,
        itemIds: [old.item.id, target.id],
      })
    ).status,
  ).toBe(200);
  const memories = (await call('/memories', owner).then((r) => r.json())) as {
    records: { itemId: string; title: string }[];
  };
  expect(memories.records[0]).toMatchObject({ itemId: target.id, title: 'Cafe' });
  const preferences = (await call('/preferences', owner).then((r) => r.json())) as {
    rediscover: { itemId: string; lastDate: string }[];
  };
  expect(preferences.rediscover).toEqual([
    expect.objectContaining({ itemId: target.id, lastDate: '2020-01-01' }),
  ]);
  await call(`/items/${target.id}`, owner, 'DELETE');
  expect(
    ((await call('/preferences', owner).then((r) => r.json())) as { rediscover: unknown[] }).rediscover,
  ).toEqual([]);
});

test('unfiled saves participate in recall and opinions without visits, cross-account access or duplicate filing', async () => {
  const owner = 'unfiledmemories';
  const first = await inboxFind(owner, 'Sunday bookshop', {
    decision: 'favorite',
    note: 'Remember the window seat',
    type: 'Books',
    context: { location: 'Brooklyn', labels: ['Sunday'] },
  });
  await inboxFind(owner, 'A name is enough');
  await inboxFind('otherunfiledmemory', 'Sunday bookshop', { decision: 'favorite' });
  const deleted = await inboxFind(owner, 'Trashed opinion', { decision: 'favorite' });
  await call(`/inbox/${deleted.id}`, owner, 'DELETE');
  const read = async (query: string, user = owner) =>
    (await call(`/memories?${query}`, user).then((response) =>
      response.json(),
    )) as import('../src/shared/memories').MemoryPage;
  const saved = await read('mode=saved&list=inbox&q=Brooklyn&label=Sunday');
  expect(saved.total).toBe(1);
  expect(saved.records[0]).toMatchObject({
    id: first.id,
    listId: null,
    listName: 'Unfiled',
    kind: 'unfiled',
    note: 'Remember the window seat',
    reaction: 'favorite',
    hasPhoto: false,
    date: new Date(first.createdAt).toISOString().slice(0, 10),
  });
  expect((await read('mode=visits')).total).toBe(0);
  expect((await read('mode=saved', 'foreignunfiledmemory')).total).toBe(0);
  const patterns = (await call('/patterns', owner).then((response) =>
    response.json(),
  )) as import('../src/shared/models').ArchivePatterns;
  expect(patterns).toMatchObject({ totalRecords: 2, favoriteCount: 1, revisitCount: 0 });
  const preferences = (await call('/preferences', owner).then((response) =>
    response.json(),
  )) as import('../src/shared/memories').Preferences;
  expect(
    preferences.groups.find((group) => group.listId === 'inbox' && group.kind === 'collection'),
  ).toMatchObject({ basis: 'records', favorite: 1, meh: 0, notAgain: 0, unrated: 1 });
  const list = await archiveCollection(owner, 'Books');
  expect(
    (
      await inboxRequest(owner, `/inbox/${first.id}/file`, {
        targetListId: list.id,
        expectedRevision: first.revision,
      })
    ).status,
  ).toBe(201);
  expect((await read('mode=saved&list=inbox')).total).toBe(1);
  expect((await read(`mode=saved&list=${list.id}`)).records[0]).toMatchObject({
    title: first.title,
    kind: 'saved',
    date: new Date(first.createdAt).toISOString().slice(0, 10),
  });
  expect((await read('mode=saved')).total).toBe(2);
  const now = Date.now();
  await platform.env.DB.batch(
    Array.from({ length: 51 }, (_, index) =>
      platform.env.DB.prepare(
        'INSERT INTO inbox_entries(id,owner_id,payload_json,created_at,updated_at) VALUES(?,?,?,?,?)',
      ).bind(
        crypto.randomUUID(),
        owner,
        JSON.stringify(itemInput.parse({ title: `Unfiled ${index}` })),
        now + index,
        now + index,
      ),
    ),
  );
  const page = await read('mode=saved&list=inbox');
  const older = await read(`mode=saved&list=inbox&offset=${page.nextOffset}`);
  expect(page.total).toBe(52);
  expect(page.records).toHaveLength(50);
  expect(older.records).toHaveLength(2);
  expect(new Set([...page.records, ...older.records].map((record) => record.id)).size).toBe(52);
  expect((await read('mode=visits&list=inbox')).total).toBe(0);
});

const unfiledPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pJ8AAAAASUVORK5CYII=',
  'base64',
);
function unfiledPhoto(
  owner: string,
  id: string,
  revision: number,
  key = crypto.randomUUID(),
  bytes: Uint8Array = unfiledPng,
) {
  return app.request(
    `https://worth.test/api/inbox/${id}/photo`,
    {
      method: 'PUT',
      headers: {
        Cookie: `preview_user=${owner}`,
        Origin: 'https://worth.test',
        'Content-Type': 'image/png',
        'Idempotency-Key': key,
        'X-Worth-Inbox-Revision': String(revision),
      },
      body: new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
    },
    platform.env,
    platform.ctx,
  );
}

test('an Unfiled memory keeps an explicit visit and photo through recall, backup, restore and atomic filing', async () => {
  const owner = 'unfiledphotomemory';
  const entry = await inboxFind(owner, 'Noodles by the window', {
    note: 'Rain outside',
    decision: 'favorite',
    memory: { happenedOn: '2025-02-11', reaction: 'meh' },
    context: { location: 'Brooklyn' },
  });
  const key = crypto.randomUUID();
  const uploads = await Promise.all([
    unfiledPhoto(owner, entry.id, 0, key),
    unfiledPhoto(owner, entry.id, 0, key),
  ]);
  expect(uploads.map((r) => r.status)).toEqual([200, 200]);
  const saved = ((await uploads[0].json()) as { entry: InboxEntry }).entry;
  expect(saved.revision).toBe(1);
  expect(saved.photo).toMatchObject({ id: key, available: true, contentType: 'image/png' });
  expect((await call(`/inbox/${entry.id}/photo`, 'unfiledphotointruder')).status).toBe(404);
  const image = await call(`/inbox/${entry.id}/photo`, owner);
  expect(image.headers.get('cache-control')).toContain('no-store');
  expect(new Uint8Array(await image.arrayBuffer())).toEqual(new Uint8Array(unfiledPng));
  const visits = (await (
    await call('/memories?mode=visits&list=inbox&from=2025-02-11&to=2025-02-11&q=Brooklyn', owner)
  ).json()) as { records: unknown[]; total: number };
  expect(visits.total).toBe(1);
  expect(visits.records[0]).toMatchObject({
    id: entry.id,
    kind: 'unfiled-visit',
    date: '2025-02-11',
    reaction: 'meh',
    hasPhoto: true,
  });
  const savedNames = (await (await call('/memories?mode=saved&list=inbox', owner)).json()) as {
    records: { date: string; reaction: string }[];
  };
  expect(savedNames.records[0].date).not.toBe('2025-02-11');
  expect(savedNames.records[0].reaction).toBe('favorite');
  const groups = (await (await call('/preferences', owner)).json()) as {
    groups: { basis: string; favorite: number; meh: number }[];
  };
  expect(groups.groups).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ basis: 'records', favorite: 1, meh: 0 }),
      expect.objectContaining({ basis: 'visits', favorite: 0, meh: 1 }),
    ]),
  );
  const summary = await (await call('/patterns', owner)).json();
  expect(summary).toMatchObject({ totalRecords: 2, revisitCount: 1, favoriteCount: 1, mehCount: 0 });
  const backupResponse = await call('/export/backup', owner);
  expect(backupResponse.status).toBe(200);
  const backup = archiveFile.parse(await backupResponse.json());
  expect(backup.schemaVersion).toBe(11);
  expect(backup.photos).toMatchObject([{ kind: 'inbox', id: entry.id }]);
  const restoredOwner = 'unfiledphotorestored';
  expect((await planCreate('/import', restoredOwner, backup)).status).toBe(201);
  const restored = ((await (await call('/inbox', restoredOwner)).json()) as { entries: InboxEntry[] })
    .entries[0];
  expect(restored.id).not.toBe(entry.id);
  expect(restored.photo?.id).not.toBe(key);
  expect(restored.memory).toEqual(entry.memory);
  expect(
    new Uint8Array(await (await call(`/inbox/${restored.id}/photo`, restoredOwner)).arrayBuffer()),
  ).toEqual(new Uint8Array(unfiledPng));
  const list = (await (
    await call('/lists', owner, 'POST', { name: 'Outings', kind: 'collection' })
  ).json()) as { list: ListDetail };
  const filing = { targetListId: list.list.id, expectedRevision: saved.revision },
    filingKey = crypto.randomUUID();
  const file = await inboxRequest(owner, `/inbox/${entry.id}/file`, filing, filingKey);
  expect(file.status).toBe(201);
  const result = (await file.json()) as { item: Item; logId: string };
  expect(result.item.decision).toBe('favorite');
  expect(result.item.createdAt).toBe(entry.createdAt);
  const log = (await (await call(`/lists/${list.list.id}/logs`, owner)).json()) as { logs: Log[] };
  expect(log.logs.find((log) => log.id === result.logId)).toMatchObject({
    happenedOn: '2025-02-11',
    note: 'Rain outside',
    context: { reaction: 'meh', location: 'Brooklyn' },
    hasPhoto: true,
  });
  expect((await inboxRequest(owner, `/inbox/${entry.id}/file`, filing, filingKey)).status).toBe(201);
  expect((await call(`/inbox/${entry.id}/photo`, owner)).status).toBe(404);
  expect((await unfiledPhoto(owner, entry.id, 0, key)).status).toBe(404);
  expect(new Uint8Array(await (await call(`/logs/${result.logId}/photo`, owner)).arrayBuffer())).toEqual(
    new Uint8Array(unfiledPng),
  );
  expect((await (await call('/memories?mode=visits', owner)).json()) as unknown).toMatchObject({
    total: 1,
    records: [{ kind: 'visit', id: result.logId }],
  });
  const gallery = (await (await call(`/logs/${result.logId}/photos`, owner)).json()) as {
    gallery: { entries: { id: string }[] };
  };
  expect(gallery.gallery.entries[0].id).toBe(key);
});

test('Unfiled photo removal and replacements reject stale writes and late retries cannot resurrect originals', async () => {
  const owner = 'unfiledphotosafety',
    entry = await inboxFind(owner, 'A name and a photo');
  const first = crypto.randomUUID();
  expect((await unfiledPhoto(owner, entry.id, 0, first)).status).toBe(200);
  expect((await unfiledPhoto(owner, entry.id, 1, first, new Uint8Array([...unfiledPng, 1]))).status).toBe(
    409,
  );
  expect((await unfiledPhoto(owner, entry.id, 0)).status).toBe(409);
  const remove = () =>
    app.request(
      `https://worth.test/api/inbox/${entry.id}/photo`,
      {
        method: 'DELETE',
        headers: {
          Cookie: `preview_user=${owner}`,
          Origin: 'https://worth.test',
          'X-Worth-Inbox-Revision': '1',
          'X-Worth-Photo-Id': first,
        },
      },
      platform.env,
      platform.ctx,
    );
  expect((await remove()).status).toBe(200);
  expect((await unfiledPhoto(owner, entry.id, 2, first)).status).toBe(410);
  const second = crypto.randomUUID();
  expect((await unfiledPhoto(owner, entry.id, 2, second)).status).toBe(200);
  expect((await remove()).status).toBe(409);
  expect(await (await call('/memories?mode=visits&list=inbox', owner)).json()).toMatchObject({ total: 0 });
  const records = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect(records.inbox[0].photo?.id).toBe(second);
  expect(records.photos).toHaveLength(0);
  expect((await planCreate('/import', 'unfiledtextrestore', records)).status).toBe(201);
  const bare = ((await (await call('/inbox', 'unfiledtextrestore')).json()) as { entries: InboxEntry[] })
    .entries[0];
  expect(bare.photo?.available).toBe(false);
  expect((await call(`/inbox/${bare.id}/photo`, 'unfiledtextrestore')).status).toBe(404);
  expect((await call(`/inbox/${entry.id}`, owner, 'DELETE')).status).toBe(204);
  expect((await call(`/inbox/${entry.id}/photo`, owner)).status).toBe(404);
  expect(
    (await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'inbox', id: entry.id }] })).status,
  ).toBe(200);
  expect((await call(`/inbox/${entry.id}/photo`, owner)).status).toBe(200);
  const target = (await (
    await call('/lists', owner, 'POST', {
      name: 'Saved names',
      kind: 'collection',
    })
  ).json()) as { list: ListDetail };
  const filed = await inboxRequest(owner, `/inbox/${entry.id}/file`, {
    targetListId: target.list.id,
    expectedRevision: 3,
  });
  expect(filed.status).toBe(201);
  const result = (await filed.json()) as { item: Item; logId: string | null };
  expect(result.logId).toBeNull();
  expect(result.item.hasPhoto).toBe(true);
  expect(await (await call(`/lists/${target.list.id}/logs`, owner)).json()).toMatchObject({ logs: [] });
  expect(new Uint8Array(await (await call(`/items/${result.item.id}/photo`, owner)).arrayBuffer())).toEqual(
    new Uint8Array(unfiledPng),
  );
});

test('older Unfiled editors preserve a memory and filing rejects a revision changed by a photo', async () => {
  const owner = 'unfiledoldeditor',
    entry = await inboxFind(owner, 'Older client', { memory: { happenedOn: '2026-04-01', reaction: null } });
  const updated = await call(`/inbox/${entry.id}`, owner, 'PUT', {
    item: { ...itemInput.parse(entry), note: 'Old client note' },
    expectedRevision: 0,
  });
  expect(updated.status).toBe(200);
  expect((await updated.json()) as unknown).toMatchObject({ entry: { memory: entry.memory, revision: 1 } });
  const list = (await (
    await call('/lists', owner, 'POST', { name: 'Later', kind: 'collection' })
  ).json()) as { list: ListDetail };
  expect((await unfiledPhoto(owner, entry.id, 1)).status).toBe(200);
  expect(
    (
      await inboxRequest(owner, `/inbox/${entry.id}/file`, {
        targetListId: list.list.id,
        expectedRevision: 1,
      })
    ).status,
  ).toBe(409);
  expect(await (await call(`/lists/${list.list.id}/items`, owner)).json()).toMatchObject({ items: [] });
  const backup = archiveFile.parse(await (await call('/export/backup', owner)).json());
  expect(archiveFile.safeParse({ ...backup, photos: [] }).success).toBe(false);
  expect(archiveFile.safeParse({ ...backup, schemaVersion: 10 }).success).toBe(false);
});

test('product details survive experiences and backups while brand evidence keeps unrated records separate and owner scoped', async () => {
  const owner = 'productdetails';
  const list = await archiveCollection(owner, 'Skincare');
  const context = itemContext.parse({
    version: 'Unscented',
    fields: [
      { name: 'Brand', value: 'Harbor' },
      { name: 'Size', value: '50 ml' },
    ],
    purchase: { price: 0, currency: 'USD' },
  });
  await archiveItem(owner, list.id, 'Daily lotion', { decision: 'favorite', type: 'Lotion', context });
  await archiveItem(owner, list.id, 'Night lotion', {
    decision: 'meh',
    context: { fields: [{ name: 'Company', value: 'harbor' }] },
  });
  await archiveItem(owner, list.id, 'Untried lotion', {
    context: { fields: [{ name: 'Maker', value: 'Harbor' }] },
  });
  await archiveItem(owner, list.id, 'Another brand', {
    decision: 'favorite',
    context: { fields: [{ name: 'Brand', value: 'Elsewhere' }] },
  });
  const input = {
    itemId: null,
    title: 'A small sample',
    type: 'Lotion',
    happenedOn: '2026-10-31',
    context: { reaction: 'favorite' },
    itemContext: context,
  };
  const key = crypto.randomUUID();
  const response = await saveExperience(owner, list.id, input, key);
  expect(response.status).toBe(201);
  const saved = (await response.json()) as { item: Item; log: Log };
  expect(saved.item.context).toEqual(context);
  expect(saved.item.decision).toBeNull();
  expect(await (await saveExperience(owner, list.id, input, key)).json()).toEqual(saved);
  expect((await saveExperience(owner, list.id, { ...input, itemId: saved.item.id })).status).toBe(400);
  const preferences = (await (await call('/preferences', owner)).json()) as Preferences;
  expect(
    preferences.groups.find(
      (group) => group.kind === 'brand' && group.basis === 'records' && group.name.toLowerCase() === 'harbor',
    ),
  ).toMatchObject({ favorite: 1, meh: 1, notAgain: 0, unrated: 2 });
  expect(
    preferences.groups.find(
      (group) => group.kind === 'brand' && group.basis === 'visits' && group.name.toLowerCase() === 'harbor',
    ),
  ).toMatchObject({ favorite: 1, meh: 0, unrated: 0 });
  const recall = (await (await call('/memories?mode=saved&brand=HARBOR', owner)).json()) as MemoryPage;
  expect(recall.total).toBe(4);
  expect(recall.records.map((record) => record.title)).not.toContain('Another brand');
  expect(
    (
      (await call('/memories?mode=saved&brand=Harbor', 'productintruder').then((result) =>
        result.json(),
      )) as MemoryPage
    ).total,
  ).toBe(0);
  expect(
    ((await call('/preferences', 'productintruder').then((result) => result.json())) as Preferences).groups,
  ).toEqual([]);
  const exported = archiveFile.parse(await (await call('/export/records', owner)).json());
  expect((await planCreate('/import', 'productsrestored', exported)).status).toBe(201);
  const restored = archiveFile.parse(await (await call('/export/records', 'productsrestored')).json());
  expect(restored.items.find((item) => item.title === 'Daily lotion')?.context).toEqual(context);
});

test('personal picks sample current owned saved records and preserve scope across another draw', async () => {
  const owner = 'pickchoices';
  const books = await archiveCollection(owner, 'Books');
  const places = await archiveCollection(owner, 'Places');
  const foreign = await archiveCollection('foreignpickchoices', 'Private');
  const favorites: Item[] = [];
  for (let i = 0; i < 6; i++) {
    favorites.push(
      await archiveItem(owner, i < 3 ? books.id : places.id, `Choice ${i}`, {
        decision: 'favorite',
        note: 'For a quiet afternoon.',
      }),
    );
  }
  const plan = await archiveItem(owner, places.id, 'A future outing', { wantToTry: true, note: 'Quiet' });
  await archiveItem(owner, books.id, 'Neutral plan', { decision: 'meh', wantToTry: true });
  await archiveItem(owner, places.id, 'Negative plan', { decision: 'would_not_again', wantToTry: true });
  const other = await archiveItem('foreignpickchoices', foreign.id, 'Private favorite', {
    decision: 'favorite',
  });
  const read = async (query: string, user = owner) => {
    const response = await call('/memories?mode=saved&' + query, user);
    expect(response.status).toBe(200);
    return response.json() as Promise<MemoryPage>;
  };
  const first = await read('pick=again&q=quiet');
  expect(first.total).toBe(6);
  expect(first.records).toHaveLength(3);
  expect(first.nextOffset).toBeNull();
  const ids = first.records.map((record) => record.id);
  const second = await read('pick=again&q=quiet&exclude=' + ids.join(','));
  expect(second.records).toHaveLength(3);
  expect(second.records.every((record) => !ids.includes(record.id))).toBe(true);
  expect(new Set([...ids, ...second.records.map((record) => record.id)])).toEqual(
    new Set(favorites.map((item) => item.id)),
  );
  const scoped = await read('pick=again&list=' + books.id);
  expect(scoped.total).toBe(3);
  expect(scoped.records.every((record) => record.listId === books.id)).toBe(true);
  expect((await read('pick=try')).records.map((record) => record.id)).toEqual([plan.id]);
  expect((await read('pick=all')).total).toBe(7);
  expect((await read('pick=all', 'foreignpickchoices')).records.map((record) => record.id)).toEqual([
    other.id,
  ]);
  expect((await call(`/memories?mode=saved&pick=all&list=${books.id}`, 'foreignpickchoices')).status).toBe(
    404,
  );
  await call(`/lists/${books.id}`, owner, 'PATCH', { archived: true });
  expect((await read('pick=again')).total).toBe(3);
  await call(`/items/${favorites[3].id}`, owner, 'DELETE');
  expect((await read('pick=again')).total).toBe(2);
});

test('comparison details come only from the dated entry when there is no note', async () => {
  const owner = 'comparehistory';
  const list = await archiveCollection(owner, 'Places');
  const input = {
    itemId: null,
    title: 'Paper Lantern',
    type: 'Restaurant',
    happenedOn: '2026-07-30',
    note: '',
    context: { order: 'Cold noodles', location: 'Queens' },
  };
  const response = await saveExperience(owner, list.id, input);
  expect(response.status).toBe(201);
  const { item, log } = (await response.json()) as { item: Item; log: Log };
  const path = `/items/${item.id}/recent-visits`;
  expect((await call(path, 'otherowner')).status).toBe(404);
  const next = await saveExperience(owner, list.id, {
    ...input,
    itemId: item.id,
    happenedOn: '2026-08-01',
    note: 'Go early.',
    context: { order: 'Lemon tea', location: 'Brooklyn' },
  });
  expect(next.status).toBe(201);
  const later = (await next.json()) as { log: Log };
  expect(await (await call(path, owner)).json()).toEqual({
    total: 2,
    visits: [
      { id: later.log.id, happenedOn: '2026-08-01', reaction: null, note: 'Go early.' },
      { id: log.id, happenedOn: '2026-07-30', reaction: null, note: '', detail: 'Cold noodles · Queens' },
    ],
  });
});

test('the Home preview uses the dated edition and location, keeping the original saved note separate', async () => {
  const owner = 'homedetails';
  const list = await archiveCollection(owner, 'Favorites');
  const item = await archiveItem(owner, list.id, 'The map', {
    type: 'Book',
    note: 'Only on the original.',
    context: itemContext.parse({ version: 'Hardcover' }),
  });
  const result = await saveExperience(owner, list.id, {
    itemId: item.id,
    title: item.title,
    happenedOn: '2026-11-02',
    note: '',
    context: { version: 'Paperback', location: 'Train' },
  });
  expect(result.status).toBe(201);
  expect(await (await call('/overview', owner)).json()).toMatchObject({
    recent: [{ itemId: item.id, type: 'Book', recordKind: 'log', note: '', detail: 'Paperback · Train' }],
  });
  expect(await (await call('/overview', 'otherhomedetail')).json()).toMatchObject({ recent: [] });
});

test('Home groups repeated visits before limiting, preserving the latest visit and other items', async () => {
  const owner = 'homerepeat';
  const list = await archiveCollection(owner, 'Coffee');
  const first = await archiveItem(owner, list.id, 'Daybreak');
  const other = await archiveItem(owner, list.id, 'Juniper');
  const db = platform.env.DB;
  const ids = Array.from({ length: 14 }, () => crypto.randomUUID());
  const now = Date.now();
  await db.batch(
    ids.map((id, index) =>
      db
        .prepare(
          "INSERT INTO logs(id,list_id,item_id,owner_id,happened_on,note,created_at,updated_at) VALUES(?,?,?,?,date('now'),?,?,?)",
        )
        .bind(id, list.id, first.id, owner, 'Visit ' + index, now + index, now + index),
    ),
  );
  await db
    .prepare('UPDATE items SET updated_at=? WHERE id=?')
    .bind(now + 13, first.id)
    .run();
  const overview = await (await call('/overview', owner)).json();
  expect(overview).toMatchObject({
    recent: [
      { id: ids[13], recordKind: 'log', itemId: first.id, visitCount: 14, note: 'Visit 13' },
      { id: other.id, recordKind: 'item', visitCount: 0 },
    ],
  });
});

test('rediscovery respects age, recent visits, picks, owner and collection boundaries', async () => {
  const owner = 'discoverfilters';
  const list = await archiveCollection(owner, 'Books');
  const favorite = await archiveItem(owner, list.id, 'Old book', {
    decision: 'favorite',
    context: itemContext.parse({ location: 'Brooklyn 100%' }),
  });
  const recent = await archiveItem(owner, list.id, 'Reading again', { decision: 'favorite' });
  const plan = await archiveItem(owner, list.id, 'Next book', { wantToTry: true });
  const db = platform.env.DB;
  await db.prepare('UPDATE items SET created_at=1 WHERE owner_id=?').bind(owner).run();
  await db
    .prepare(
      "INSERT INTO logs(id,list_id,item_id,owner_id,happened_on,created_at,updated_at) VALUES(?,?,?,?,date('now'),1,1)",
    )
    .bind(crypto.randomUUID(), list.id, recent.id, owner)
    .run();
  await archiveItem(owner, list.id, 'New plan', { wantToTry: true });
  await archiveItem(owner, list.id, 'New favorite', { decision: 'favorite' });
  await db
    .prepare('INSERT INTO inbox_entries(id,owner_id,payload_json,created_at,updated_at) VALUES(?,?,?,1,1)')
    .bind(crypto.randomUUID(), owner, JSON.stringify({ title: 'Unfiled', decision: 'favorite' }))
    .run();
  const read = async (query: string, user = owner) =>
    (await (await call('/memories?mode=saved&rediscover=' + query, user)).json()) as MemoryPage;
  const discover = async (params: string, user = owner) =>
    (await (await call('/memories?mode=saved&suggest=1&' + params, user)).json()) as MemoryPage;
  const local = await discover('location=brooklyn');
  expect(local.total).toBe(1);
  expect(local.suggestion).toMatchObject({ title: 'Old book', id: favorite.id, listId: list.id });
  expect((await discover('location=%25&pick=all')).records.map((r) => r.id)).toEqual([favorite.id]);
  expect((await discover('location=_')).total).toBe(0);
  expect((await discover('location=brooklyn&q=missing')).suggestion).toBeUndefined();
  expect((await discover('location=brooklyn', 'strangerfilters')).suggestion).toBeUndefined();
  expect((await discover('list=inbox')).suggestion).toMatchObject({ kind: 'unfiled', title: 'Unfiled' });
  expect((await discover('pick=again')).suggestion).toBeUndefined();
  expect((await read('favorites')).records.map((row) => row.title).sort()).toEqual(['Old book', 'Unfiled']);
  expect(
    (await read('favorites&list=' + list.id + '&pick=again')).records.map((record) => record.id),
  ).toEqual([favorite.id]);
  expect((await read('plans')).records.map((record) => record.id)).toEqual([plan.id]);
  expect((await read('favorites', 'other-reader')).total).toBe(0);
  expect((await call('/memories?rediscover=plans', owner)).status).toBe(400);
});

test('Insights attributes each Unfiled visit to its find and keeps the same evidence after filing', async () => {
  const owner = 'unfiledinsights';
  const find = await inboxFind(owner, 'Little fountain', {
    decision: 'favorite',
    note: 'First impression',
    memory: { happenedOn: '2021-06-01', reaction: 'meh' },
  });
  const read = async (who = owner) => (await (await call('/preferences', who)).json()) as Preferences;
  const db = platform.env.DB;
  const add = async (day: string, reaction: string | null, note: string) => {
    const id = crypto.randomUUID();
    await db
      .prepare(
        'INSERT INTO inbox_visits(id,inbox_id,owner_id,happened_on,context_json,created_at,note) VALUES(?,?,?,?,?,1,?)',
      )
      .bind(id, find.id, owner, day, JSON.stringify({ reaction }), note)
      .run();
    return id;
  };
  const second = await add('2021-06-02', 'meh', 'A little noisy');
  const third = await add('2021-06-03', 'favorite', 'Plenty of shade');
  await add('2021-06-04', 'favorite', 'Came back at noon');
  const result = await read();
  expect(await (await call('/patterns', owner)).json()).toMatchObject({
    totalRecords: 5,
    revisitCount: 4,
    mostReturned: { listId: null, itemId: find.id, listName: 'Unfiled', count: 4 },
  });
  expect(result.returns).toEqual([
    { itemId: find.id, listId: null, title: find.title, visits: 4, favorites: 2, lastDate: '2021-06-04' },
  ]);
  expect(result.rediscover).toMatchObject([{ itemId: find.id, listId: null, lastDate: '2021-06-04' }]);
  expect(result.change).toMatchObject({
    itemId: find.id,
    listId: null,
    split: 2,
    visits: 4,
    history: [
      { id: find.id, note: 'First impression' },
      { id: second, note: 'A little noisy' },
      { id: third, note: 'Plenty of shade' },
      { reaction: 'favorite' },
    ],
  });
  expect((await read('foreigninsights')).returns).toEqual([]);
  const missing = await add('2021-06-05', null, 'No rating');
  expect((await read()).change).toBeUndefined();
  await db.prepare('UPDATE inbox_visits SET trashed_at=1 WHERE id=?').bind(missing).run();
  expect((await read()).change?.visits).toBe(4);
  const list = await archiveCollection(owner, 'Parks');
  const filed = await inboxRequest(owner, '/inbox/' + find.id + '/file', {
    targetListId: list.id,
    expectedRevision: find.revision,
  });
  expect(filed.status).toBe(201);
  const after = await read();
  expect(after.returns).toMatchObject([{ listId: list.id, visits: 4, favorites: 2 }]);
  expect(after.change?.history.map((v) => v.note)).toEqual(result.change?.history.map((v) => v.note));
  await db.prepare('UPDATE lists SET archived=1 WHERE id=?').bind(list.id).run();
  expect(await read()).toMatchObject({ returns: [], rediscover: [], groups: [] });
});

test('a change of heart requires sustained visit reactions in one active collection', async () => {
  const owner = 'heart';
  const list = await archiveCollection(owner, 'Coffee');
  const item = await archiveItem(owner, list.id, 'Daybreak', { decision: 'would_not_again' });
  const db = platform.env.DB;
  const read = async (user = owner) =>
    (await (await call('/preferences', user)).json()) as import('../src/shared/memories').Preferences;
  const add = async (day: string, reaction: string | null) =>
    db
      .prepare(
        'INSERT INTO logs(id,list_id,item_id,owner_id,happened_on,context_json,created_at,updated_at) VALUES(?,?,?,?,?,?,1,1)',
      )
      .bind(crypto.randomUUID(), list.id, item.id, owner, '2025-10-' + day, JSON.stringify({ reaction }))
      .run();
  await add('11', 'meh');
  await add('10', 'meh');
  await add('12', 'favorite');
  expect((await read()).change).toBeUndefined();
  await add('13', 'favorite');
  const result = await read();
  expect(result.change).toMatchObject({
    itemId: item.id,
    split: 2,
    visits: 4,
    hasPhoto: false,
    history: [
      { date: '2025-10-10', reaction: 'meh' },
      { date: '2025-10-11', reaction: 'meh' },
      { date: '2025-10-12', reaction: 'favorite' },
      { date: '2025-10-13', reaction: 'favorite' },
    ],
  });
  expect(result.returns[0]).not.toHaveProperty('history');
  expect((await read('outsideheart')).change).toBeUndefined();
  await db.prepare('UPDATE lists SET archived=1 WHERE id=?').bind(list.id).run();
  expect((await read()).change).toBeUndefined();
  await db.prepare('UPDATE lists SET archived=0 WHERE id=?').bind(list.id).run();
  await add('14', 'meh');
  expect((await read()).change).toBeUndefined();
  await add('15', null);
  await add('16', 'meh');
  await add('17', 'meh');
  await add('18', 'favorite');
  await add('19', 'favorite');
  expect((await read()).change).toBeUndefined();
  await add('20', 'favorite');
  await add('21', 'favorite');
  await add('22', 'favorite');
  expect((await read()).change).toMatchObject({ split: 2, visits: 13 });
  await add('22', 'favorite');
  expect((await read()).change).toBeUndefined();
});

test('year in review uses original save dates and actual visits, including unfiled and excluding other accounts', async () => {
  const owner = 'yearreview';
  const list = await archiveCollection(owner, 'Places');
  const cafe = await archiveItem(owner, list.id, 'Coffee', { decision: 'favorite', note: 'private note' });
  const db = platform.env.DB;
  await db
    .prepare('UPDATE items SET created_at=? WHERE id=?')
    .bind(Date.parse('2024-12-31T23:59:59Z'), cafe.id)
    .run();
  for (const day of ['2023-12-31', '2024-01-01', '2024-02-29', '2025-01-01']) {
    await db
      .prepare(
        'INSERT INTO logs(id,list_id,item_id,owner_id,happened_on,created_at,updated_at) VALUES(?,?,?,?,?,1,1)',
      )
      .bind(crypto.randomUUID(), list.id, cafe.id, owner, day)
      .run();
  }
  await db
    .prepare('INSERT INTO inbox_entries(id,owner_id,payload_json,created_at,updated_at) VALUES(?,?,?,?,1)')
    .bind(
      crypto.randomUUID(),
      owner,
      JSON.stringify({
        title: 'Bookshop',
        note: 'private note',
        memory: { happenedOn: '2024-12-24', reaction: 'favorite' },
      }),
      Date.parse('2024-03-01'),
    )
    .run();
  const read = async (year: string, user = owner) => {
    const response = await call('/year-review?year=' + year, user);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.status).toBe(200);
    return response.json() as Promise<import('../src/shared/year-review').YearReview>;
  };
  const highlights = async (user = owner) =>
    (await (
      await call('/year-review?year=2024&highlights=1', user)
    ).json()) as import('../src/shared/year-review').YearReview;
  const privateReview = await highlights();
  expect(privateReview.months.map((m) => m.highlight)).toMatchObject([
    { kind: 'saved', id: cafe.id, note: 'private note', date: '2024-12-31' },
    { kind: 'unfiled', title: 'Bookshop', date: '2024-03-01' },
    { kind: 'visit', title: 'Coffee', date: '2024-02-29', hasPhoto: false },
    { kind: 'visit', date: '2024-01-01' },
  ]);
  expect((await highlights('strangerreview')).months).toEqual([]);
  const review = await read('2024');
  expect(review).toMatchObject({
    years: ['2025', '2024', '2023'],
    saved: 2,
    favorites: 1,
    visits: 3,
    mostVisited: { id: cafe.id, title: 'Coffee', visits: 2 },
    finds: [{ id: cafe.id, title: 'Coffee' }],
    months: [
      { month: '2024-12', saved: 1, visits: 1 },
      { month: '2024-03', saved: 1, visits: 0 },
      { month: '2024-02', saved: 0, visits: 1 },
      { month: '2024-01', saved: 0, visits: 1 },
    ],
  });
  expect(review.mostVisited?.photo).toBeNull();
  await db
    .prepare(
      "INSERT INTO log_photos(log_id,owner_id,content_type,data,updated_at) SELECT id,owner_id,'image/png',X'FF',1 FROM logs WHERE owner_id=?",
    )
    .bind(owner)
    .run();
  const photoLog = await db
    .prepare("SELECT id FROM logs WHERE owner_id=? AND happened_on='2024-02-29'")
    .bind(owner)
    .first('id');
  expect((await highlights()).months[2].highlight).toMatchObject({ id: photoLog, hasPhoto: true });
  expect((await read('2024')).mostVisited?.photo).toBe('/api/logs/' + photoLog + '/photo');
  await db
    .prepare(
      "INSERT INTO item_photos(item_id,owner_id,content_type,data,updated_at) VALUES(?,?,'image/png',X'FF',1)",
    )
    .bind(cafe.id, owner)
    .run();
  const illustrated = await read('2024');
  expect(illustrated.mostVisited?.photo).toBe('/api/items/' + cafe.id + '/photo');
  expect(illustrated.finds[0].photo).toBe(illustrated.mostVisited?.photo);
  const unfiled = crypto.randomUUID();
  await db
    .prepare('INSERT INTO inbox_entries(id,owner_id,payload_json,created_at,updated_at) VALUES(?,?,?,?,1)')
    .bind(
      unfiled,
      owner,
      JSON.stringify({ title: 'Unfiled find', decision: 'favorite' }),
      Date.parse('2023-01-03'),
    )
    .run();
  await db
    .prepare(
      "INSERT INTO inbox_photos(id,inbox_id,owner_id,content_type,data,created_at) VALUES(?,?,?,'image/png',X'FF',1)",
    )
    .bind(crypto.randomUUID(), unfiled, owner)
    .run();
  expect((await read('2023')).finds[0]).toMatchObject({
    listId: null,
    photo: '/api/inbox/' + unfiled + '/photo',
  });
  await db.prepare('UPDATE inbox_photos SET removed_at=2,data=NULL WHERE inbox_id=?').bind(unfiled).run();
  expect((await read('2023')).finds[0].photo).toBeNull();
  expect(JSON.stringify(review)).not.toContain('private note');
  expect(await read('2024', 'strangerreview')).toMatchObject({
    years: [],
    saved: 0,
    visits: 0,
    finds: [],
    mostVisited: null,
  });
  expect(await read('2025')).toMatchObject({ saved: 0, visits: 1, mostVisited: null });
  expect((await call('/year-review?year=2024-01', owner)).status).toBe(400);
  await db.prepare('UPDATE lists SET archived=1 WHERE id=?').bind(list.id).run();
  expect((await highlights()).months.map((m) => m.highlight?.kind)).toEqual(['unfiled-visit', 'unfiled']);
  expect(await read('2024')).toMatchObject({
    saved: 1,
    favorites: 0,
    visits: 1,
    finds: [],
    mostVisited: null,
  });
});

test('plan visits are atomic, owner scoped and retryable, with separate notes, photos and calls', async () => {
  const owner = 'planvisits',
    list = await archiveCollection(owner, 'Cafés');
  const item = await archiveItem(owner, list.id, 'Café', {
    wantToTry: true,
    note: 'Try the special',
    decision: 'favorite',
  });
  const key = crypto.randomUUID();
  const plan = {
    expectedUpdatedAt: item.updatedAt,
    useAsOverall: false,
    photo: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS3sAAAAASUVORK5CYII=',
  };
  const body = {
    itemId: item.id,
    title: item.title,
    note: 'Too sweet',
    context: { reaction: 'meh' },
    happenedOn: '2026-10-07',
    plan,
  };
  expect((await saveExperience(owner, list.id, { ...body, plan: { ...plan, photo: 'oops' } })).status).toBe(
    415,
  );
  expect(
    (await saveExperience(owner, list.id, { ...body, plan: { ...plan, expectedUpdatedAt: 1 } })).status,
  ).toBe(409);
  const saved = await saveExperience(owner, list.id, body, key);
  expect(saved.status).toBe(201);
  const result = (await saved.json()) as { item: Item; log: Log };
  expect(result.item).toMatchObject({
    note: item.note,
    hasPhoto: false,
    tried: true,
    wantToTry: false,
    decision: 'favorite',
    logCount: 1,
  });
  expect(result.log).toMatchObject({ note: 'Too sweet', hasPhoto: true, context: { reaction: 'meh' } });
  expect((await call(`/logs/${result.log.id}/photo`, owner)).status).toBe(200);
  expect(await (await saveExperience(owner, list.id, body, key)).json()).toEqual(result);
  expect((await saveExperience(owner, list.id, body)).status).toBe(409);
  const path = `/items/${item.id}/recent-visits`;
  expect((await call(path, 'otherowner')).status).toBe(404);
  expect(await (await call(path, owner)).json()).toEqual({
    total: 1,
    visits: [{ id: result.log.id, happenedOn: body.happenedOn, note: body.note, reaction: 'meh' }],
  });
  const next = await archiveItem(owner, list.id, 'Another', { wantToTry: true });
  const change = {
    ...body,
    itemId: next.id,
    plan: { expectedUpdatedAt: next.updatedAt, useAsOverall: true },
  };
  expect((await saveExperience(owner, list.id, { ...change, context: {} })).status).toBe(400);
  expect(await (await saveExperience(owner, list.id, change)).json()).toMatchObject({
    item: { decision: 'meh', tried: true },
    log: { title: 'Another' },
  });
});

test('Unfiled visits preserve the plan, travel through backups and file together exactly once', async () => {
  const owner = 'loosevisits',
    other = 'looseother',
    entry = await inboxFind(owner, 'Hillside', {
      note: 'Keep the view',
      wantToTry: true,
      decision: 'favorite',
    });
  const url = '/inbox/' + entry.id + '/visits',
    key = crypto.randomUUID();
  const visit = {
    expectedRevision: 0,
    happenedOn: '2025-04-20',
    note: 'Elderberry soda',
    context: { reaction: 'meh', order: 'soda' },
    useAsOverall: false,
    photo: btoa(String.fromCharCode(...new Uint8Array(unfiledPng))),
  };
  expect((await inboxRequest(other, url, visit)).status).not.toBe(201);
  expect((await inboxRequest(owner, url, { ...visit, photo: 'oops' })).status).toBe(415);
  const responses = await Promise.all([
    inboxRequest(owner, url, visit, key),
    inboxRequest(owner, url, visit, key),
  ]);
  expect(responses.map((r) => r.status)).toEqual([201, 201]);
  const saved = ((await responses[0].json()) as { entry: InboxEntry }).entry;
  expect(saved).toMatchObject({
    note: entry.note,
    tried: true,
    wantToTry: false,
    decision: 'favorite',
    revision: 1,
    visits: [{ note: visit.note, photo: { available: true } }],
  });
  expect((await inboxRequest(owner, url, visit)).status).toBe(409);
  expect((await inboxRequest(owner, url, { ...visit, note: 'changed' }, key)).status).toBe(409);
  const again = await inboxRequest(owner, url, {
    ...visit,
    expectedRevision: 1,
    photo: undefined,
    useAsOverall: true,
    happenedOn: '2025-04-22',
    note: 'Over ice',
  });
  expect(await again.json()).toMatchObject({
    entry: { decision: 'meh', revision: 2, visits: [{ note: 'Over ice' }, { note: visit.note }] },
  });
  const photoPath = '/inbox-visits/' + saved.visits![0].id + '/photo';
  expect((await call(photoPath, other)).status).toBe(404);
  expect(new Uint8Array(await (await call(photoPath, owner)).arrayBuffer())).toEqual(
    new Uint8Array(unfiledPng),
  );
  expect(await (await call('/search?q=Elderberry', owner)).json()).toMatchObject({
    results: [{ id: entry.id, detail: visit.note, visitId: saved.visits![0].id }],
  });
  expect(await (await call('/memories?mode=visits&list=inbox', owner)).json()).toMatchObject({
    total: 2,
    records: [{ note: 'Over ice' }, { itemId: entry.id, hasPhoto: true }],
  });
  const backup = archiveFile.parse(await (await call('/export/backup', owner)).json());
  expect(backup.schemaVersion).toBe(12);
  expect(archiveFile.safeParse({ ...backup, schemaVersion: 11 }).success).toBe(false);
  expect((await planCreate('/import', other, backup)).status).toBe(201);
  const restored = ((await (await call('/inbox', other)).json()) as { entries: InboxEntry[] }).entries[0];
  expect(restored.visits).toHaveLength(2);
  expect(restored.visits![1].id).not.toBe(saved.visits![0].id);
  expect(restored.visits![1].photo?.available).toBe(true);
  const list = await archiveCollection(other, 'Drinks');
  const filed = await inboxRequest(other, '/inbox/' + restored.id + '/file', {
    expectedRevision: restored.revision,
    targetListId: list.id,
  });
  expect(filed.status).toBe(201);
  expect(await filed.json()).toMatchObject({ item: { note: entry.note, decision: 'meh' } });
  expect(await (await call('/memories?mode=visits', other)).json()).toMatchObject({
    total: 2,
    records: [
      { kind: 'visit', note: 'Over ice' },
      { kind: 'visit', hasPhoto: true, note: visit.note },
    ],
  });
  expect((await call('/inbox-visits/' + restored.visits![1].id + '/photo', other)).status).toBe(404);
});

test('repeat experiences keep the overall call until explicitly changed', async () => {
  const owner = 'repeatdraft',
    list = await archiveCollection(owner, 'Books'),
    item = await archiveItem(owner, list.id, 'Light', { decision: 'favorite' });
  const request = {
    itemId: item.id,
    title: item.title,
    happenedOn: '2025-08-08',
    context: { reaction: 'meh', version: 'Paper' },
    plan: { repeat: true, expectedUpdatedAt: item.updatedAt, useAsOverall: false },
  };
  const response = await saveExperience(owner, list.id, request);
  expect(await response.json()).toMatchObject({
    item: { decision: 'favorite' },
    log: { context: { reaction: 'meh', version: 'Paper' } },
  });
  expect((await saveExperience(owner, list.id, request)).status).toBe(409);
});

test('a Discover plan links to an actual Favorite in the same collection and ignores archived or unrelated evidence', async () => {
  const owner = 'drawproof',
    list = await archiveCollection(owner, 'Coffee'),
    other = await archiveCollection(owner, 'Elsewhere');
  const plan = await archiveItem(owner, list.id, 'Juniper', {
    note: 'Try the maple cortado.',
    wantToTry: true,
  });
  const add = async (listId: string) => {
    const cafe = await archiveItem(owner, listId, 'Daybreak', { decision: 'favorite' });
    const response = await saveExperience(owner, listId, {
      title: cafe.title,
      itemId: cafe.id,
      context: { order: 'Cortado', reaction: 'favorite' },
      note: 'Quiet before nine',
      happenedOn: '2025-12-01',
    });
    return ((await response.json()) as { log: Log }).log;
  };
  const draw = async () =>
    ((await (await call('/memories?mode=saved&pick=try', owner)).json()) as MemoryPage).records[0];
  await add(other.id);
  expect((await draw()).evidence).toBeUndefined();
  const log = await add(list.id);
  expect(await draw()).toMatchObject({
    id: plan.id,
    evidence: {
      id: log.id,
      listId: list.id,
      title: 'Daybreak',
      shared: 'cortado',
      note: 'Quiet before nine',
    },
  });
  await call('/logs/' + log.id, owner, 'DELETE');
  expect((await draw()).evidence).toBeUndefined();
});

test('journal search keeps standalone visits without a call and excludes legacy activity labels and items', async () => {
  const owner = 'standalonevisits';
  const list = await archiveCollection(owner, 'Parks');
  const legacy = await legacyList(owner);
  const id = crypto.randomUUID();
  await platform.env.DB.batch([
    platform.env.DB.prepare(
      "INSERT INTO logs(id,list_id,owner_id,title,happened_on,created_at,updated_at) VALUES(?,?,?,'Park bench','2025-11-15',1,1)",
    ).bind(id, list.id, owner),
    platform.env.DB.prepare(
      "INSERT INTO items(id,list_id,owner_id,title,context_json,created_at,updated_at) VALUES(?,?,?,'Bench press',?,1,1)",
    ).bind(crypto.randomUUID(), legacy.id, owner, JSON.stringify({ labels: ['Old routine'] })),
  ]);
  const search = async (filter: string) => (await call('/search?q=Bench' + filter, owner)).json();
  expect(await search('&call=none&basis=visit')).toMatchObject({
    results: [{ id, kind: 'log', itemId: null }],
  });
  expect(await search('')).toMatchObject({ results: [{ id }] });
  expect(await search('&call=favorite')).toMatchObject({ results: [] });
  expect(await (await call('/labels', owner)).json()).toEqual({ labels: [] });
});

test('search keeps the save date and opinion separate from an Unfiled experience', async () => {
  const owner = 'independentdates';
  const entry = await inboxFind(owner, 'Redwood', {
    memory: { happenedOn: '2025-02-08', reaction: 'meh' },
    decision: 'favorite',
    note: 'Late afternoon',
    context: { location: 'Queens' },
  });
  const saved = '2025-03-01',
    experienced = '2025-02-08';
  await platform.env.DB.prepare('UPDATE inbox_entries SET created_at=? WHERE owner_id=? AND id=?')
    .bind(Date.parse(saved + 'T00:10:00Z'), owner, entry.id)
    .run();
  const search = async (filter: string) =>
    (
      await (
        await call('/search?q=Redwood&' + filter, owner)
      ).json<{ results: import('../src/shared/models').SearchResult[] }>()
    ).results;
  const on = (date: string) => 'from=' + date + '&to=' + date;
  expect(await search('basis=overall&' + on(saved))).toMatchObject([{ date: saved, decision: 'favorite' }]);
  expect(await search('basis=overall&' + on(experienced))).toEqual([]);
  expect(await search('basis=visit&' + on(saved))).toEqual([]);
  expect(await search('basis=visit&' + on(experienced))).toMatchObject([
    { date: experienced, decision: 'meh', visitReaction: true },
  ]);
  expect(await search('call=favorite&' + on(experienced))).toEqual([]);
  expect(await search('call=meh&' + on(saved))).toEqual([]);
  expect(await search(on(saved))).toMatchObject([{ date: saved, decision: 'favorite' }]);
  expect(await search(on(experienced))).toMatchObject([
    { date: experienced, decision: 'meh', visitReaction: true },
  ]);
  expect(await search('')).toMatchObject([{ date: saved, decision: 'favorite' }]);
  expect(await search('call=meh')).toMatchObject([
    { date: experienced, decision: 'meh', visitReaction: true },
  ]);
  expect(await search('scope=logs')).toMatchObject([
    { date: experienced, decision: 'meh', visitReaction: true },
  ]);
  expect(await search('basis=visit&call=favorite')).toEqual([]);
  const list = await archiveCollection(owner, 'Outings');
  expect(
    (
      await inboxRequest(owner, '/inbox/' + entry.id + '/file', {
        targetListId: list.id,
        expectedRevision: entry.revision,
      })
    ).status,
  ).toBe(201);
  expect(await search('basis=overall&' + on(saved))).toMatchObject([
    { date: saved, decision: 'favorite', kind: 'item' },
  ]);
  expect(await search('basis=visit&' + on(experienced))).toMatchObject([
    { date: experienced, decision: 'meh', kind: 'log' },
  ]);
});

test('Memories can find the same edition and order before and after filing', async () => {
  const owner = 'editionrecall';
  const entry = await inboxFind(owner, 'Garden gate', {
    context: { version: 'Hardcover' },
    memory: { happenedOn: '2025-03-10', reaction: 'meh' },
  });
  const add = await inboxRequest(owner, '/inbox/' + entry.id + '/visits', {
    expectedRevision: 0,
    happenedOn: '2025-04-17',
    note: '',
    context: { version: 'Paperback', order: 'Signed copy', reaction: 'favorite' },
    useAsOverall: false,
  });
  expect(add.status).toBe(201);
  const repeat = (await add.json<{ entry: InboxEntry }>()).entry.visits![0];
  const recall = async (q: string, mode = 'visits', who = owner) => {
    const response = await call('/memories?mode=' + mode + '&q=' + encodeURIComponent(q), who);
    expect(response.status).toBe(200);
    return ((await response.json()) as MemoryPage).records;
  };
  const check = async () => {
    expect(await recall('Hardcover', 'saved')).toMatchObject([{ title: entry.title, version: 'Hardcover' }]);
    expect(await recall('Hardcover')).toMatchObject([
      { date: '2025-03-10', version: 'Hardcover', order: '' },
    ]);
    const expected = [{ date: '2025-04-17', id: repeat.id, version: 'Paperback', order: 'Signed copy' }];
    expect(await recall('Paperback')).toMatchObject(expected);
    expect(await recall('Signed copy')).toMatchObject(expected);
    expect(await recall('Paperback', 'saved')).toEqual([]);
    expect(await recall('Paperback', 'visits', 'othereditionowner')).toEqual([]);
  };
  await check();
  const list = await archiveCollection(owner, 'Books');
  const filed = await inboxRequest(owner, '/inbox/' + entry.id + '/file', {
    targetListId: list.id,
    expectedRevision: 1,
  });
  expect(filed.status).toBe(201);
  await check();
  await call('/logs/' + repeat.id, owner, 'DELETE');
  expect(await recall('Paperback')).toEqual([]);
});

test('an edition alone is not an order shared with a Discover pick', async () => {
  const owner = 'editionpicks';
  const plan = await inboxFind(owner, 'Paperback for the train', { wantToTry: true, tried: false });
  const entry = await inboxFind(owner, 'Quiet reading', { decision: 'favorite' });
  const response = await inboxRequest(owner, '/inbox/' + entry.id + '/visits', {
    expectedRevision: 0,
    happenedOn: '2025-03-19',
    note: '',
    context: { version: 'Paperback', reaction: 'favorite' },
    useAsOverall: false,
  });
  expect(response.status).toBe(201);
  const [pick] = ((await (await call('/memories?mode=saved&pick=try', owner)).json()) as MemoryPage).records;
  expect(pick.id).toBe(plan.id);
  expect(pick.evidence).toBeUndefined();
});

test('a pick uses the most recent dated entry even when a later save was backdated', async () => {
  const owner = 'unfiledevidence';
  const entry = await inboxFind(owner, 'River park', {
    memory: { happenedOn: '2025-09-06', reaction: 'meh' },
    decision: 'favorite',
    note: 'No seats left',
  });
  const pick = async () =>
    ((await (await call('/memories?mode=saved&pick=again', owner)).json()) as MemoryPage).records[0];
  const initial = {
    listId: null,
    id: entry.id,
    itemId: entry.id,
    date: '2025-09-06',
    note: entry.note,
    reaction: 'meh',
  };
  expect((await pick()).evidence).toMatchObject(initial);
  const add = async (date: string, expectedRevision: number) => {
    const reply = await inboxRequest(owner, '/inbox/' + entry.id + '/visits', {
      expectedRevision,
      happenedOn: date,
      note: 'On the bench',
      context: { reaction: 'favorite' },
      useAsOverall: false,
    });
    expect(reply.status).toBe(201);
    return (await reply.json<{ entry: InboxEntry }>()).entry;
  };
  await add('2025-09-01', 0);
  expect((await pick()).evidence).toMatchObject(initial);
  const latest = await add('2025-09-15', 1);
  const visitId = latest.visits![0].id;
  expect((await pick()).evidence).toMatchObject({ id: visitId, date: '2025-09-15', reaction: 'favorite' });
  await platform.env.DB.prepare('UPDATE inbox_visits SET trashed_at=1 WHERE id=?').bind(visitId).run();
  expect((await pick()).evidence).toMatchObject(initial);
  expect(await (await call('/memories?mode=saved&pick=again', 'foreignpicks')).json()).toMatchObject({
    records: [],
  });
});

test('Unfiled visit edits preserve the original, filter each visit and recover photos from Trash', async () => {
  const owner = 'editvisit',
    entry = await inboxFind(owner, 'Garden', { decision: 'favorite', note: 'Keep this' });
  const path = '/inbox/' + entry.id + '/visits';
  const body = {
    expectedRevision: 0,
    happenedOn: '2025-08-02',
    context: { order: 'oat', reaction: 'favorite', location: 'West Village' },
    note: 'Cortado',
    useAsOverall: false,
  };
  const first = await (await inboxRequest(owner, path, body)).json<{ entry: InboxEntry }>();
  const id = first.entry.visits![0].id,
    edit = path + '/' + id;
  const patch = {
    expectedRevision: 1,
    happenedOn: '2025-08-03',
    reaction: 'meh',
    note: 'Cortado again',
    photo: btoa(String.fromCharCode(...new Uint8Array(unfiledPng))),
  };
  expect((await call(edit, 'outside', 'PUT', patch)).ok).toBe(false);
  expect(await (await call(edit, owner, 'PUT', patch)).json()).toMatchObject({
    entry: {
      decision: 'favorite',
      note: 'Keep this',
      revision: 2,
      visits: [
        {
          id,
          note: patch.note,
          context: { order: 'oat', location: 'West Village', reaction: 'meh' },
          photo: { available: true },
        },
      ],
    },
  });
  expect((await call(edit, owner, 'PUT', patch)).status).toBe(409);
  expect((await inboxRequest(owner, path, { ...body, expectedRevision: 2 })).status).toBe(201);
  const search = async (q: string) =>
    (await call('/search?' + q, owner)).json<{ results: import('../src/shared/models').SearchResult[] }>();
  expect((await search('q=cortado&location=village&basis=visit')).results).toHaveLength(2);
  expect(
    (await search('q=cortado&basis=visit&from=2025-08-03&to=2025-08-03&call=meh')).results,
  ).toMatchObject([{ visitId: id, hasPhoto: true, date: patch.happenedOn }]);
  expect((await search('q=cortado&basis=overall')).results).toHaveLength(0);
  expect((await search('q=Garden&basis=overall&call=favorite')).results).toHaveLength(1);
  expect((await call('/search?from=2025-04-03&to=2025-04-01', owner)).status).toBe(400);
  expect((await call(edit, owner, 'PUT', { trash: true, expectedRevision: 3 })).ok).toBe(true);
  expect((await search('q=cortado')).results).toHaveLength(1);
  const photo = '/inbox-visits/' + id + '/photo';
  expect((await call(photo, owner)).status).toBe(404);
  expect(await (await call('/trash', owner)).json()).toMatchObject({ entries: [{ kind: 'visit', id }] });
  expect((await call('/trash/restore', owner, 'POST', { entries: [{ kind: 'visit', id }] })).ok).toBe(true);
  expect((await call(photo, owner)).status).toBe(200);
  expect((await call(edit, owner, 'PUT', { ...patch, photo: null, expectedRevision: 5 })).ok).toBe(true);
  expect((await call(photo, owner)).status).toBe(404);
});

test('filing into a reviewed match is guarded, replayable and reversible', async () => {
  const owner = 'filematch',
    list = await archiveCollection(owner, 'Drinks'),
    item = await archiveItem(owner, list.id, 'Garden', { decision: 'favorite', note: 'Keep mine' });
  const entry = await inboxFind(owner, ' garden ', { note: 'Imported' });
  const path = '/inbox/' + entry.id;
  await inboxRequest(owner, path + '/visits', {
    expectedRevision: 0,
    happenedOn: '2025-08-04',
    note: 'Tasting',
    context: { reaction: 'meh', location: 'Soho' },
    useAsOverall: false,
  });
  const merge = { id: item.id, updatedAt: item.updatedAt };
  const body = { targetListId: list.id, expectedRevision: 1, merge },
    key = crypto.randomUUID();
  expect(
    (await inboxRequest(owner, path + '/file', { ...body, merge: { ...merge, updatedAt: 0 } })).status,
  ).toBe(409);
  const save = async () =>
    (await inboxRequest(owner, path + '/file', body, key)).json<{ sourceId: string; item: Item }>();
  const result = await save();
  expect(result.item).toMatchObject({ id: item.id, note: 'Keep mine', decision: 'favorite', logCount: 1 });
  expect(await save()).toEqual(result);
  expect(await (await call('/search?basis=visit&location=soho&call=meh', owner)).json()).toMatchObject({
    results: [{ itemId: item.id }],
  });
  expect(
    await (await call('/items/' + item.id + '/separate/' + result.sourceId, owner, 'POST', {})).json(),
  ).toMatchObject({ item: { id: result.sourceId, note: 'Imported', logCount: 1 } });
});
