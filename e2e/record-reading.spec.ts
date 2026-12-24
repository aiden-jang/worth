import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { inboxPayload } from '../src/shared/inbox';
import { emptyItemContext } from '../src/shared/item-context';
import type { Log } from '../src/shared/models';
import { test, expect, item, list } from './fixtures';
import { editItem } from './navigation';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function capture(page: Page, name: string, project: string) {
  if (!process.env.WORTH_READING_QA) return;
  await mkdir(process.env.WORTH_READING_QA, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${process.env.WORTH_READING_QA}/${name}-${project}.png` });
}

test('the saved item puts Edit, the opinion and note, and expandable history within reach', async ({
  page,
  archive,
}, info) => {
  const id = '55555555-5555-4555-8555-555555555555';
  const plum = {
    ...item,
    id,
    title: 'Plum Lantern',
    type: 'Junmai ginjo',
    note: 'Too sweet for me.',
    decision: 'would_not_again' as const,
    logCount: 2,
  };
  archive.list.name = 'Drinks';
  archive.items.push(plum);
  archive.logs = [
    { id: 'plum-chilled', date: '2026-12-02', note: 'Tried it chilled.' },
    { id: 'plum-first', date: '2026-11-21', note: 'First taste.' },
  ].map(({ id: visitId, date, note }) => ({
    id: visitId,
    listId: list.id,
    itemId: id,
    title: '',
    happenedOn: date,
    note,
    amount: null,
    unit: '',
    sets: null,
    reps: null,
    hasPhoto: false,
    createdAt: 1,
    updatedAt: 1,
  }));
  await page.route('**/api/search?*', (route) =>
    route.fulfill({
      json: {
        results: [
          {
            id,
            kind: 'item',
            listId: list.id,
            listName: 'Drinks',
            title: plum.title,
            detail: plum.note,
            decision: plum.decision,
            matches: { detail: plum.type, note: plum.note },
          },
        ],
        nextOffset: null,
      },
    }),
  );
  await page.goto('/search?q=ginjo');
  await page.getByRole('link', { name: /Plum Lantern/ }).click();
  const reader = page.getByRole('dialog', { name: plum.title, exact: true });
  const header = reader.locator('header');
  const edit = reader.locator('.record-reader-actions').getByRole('button', { name: 'Edit', exact: true });
  const card = reader.getByRole('complementary', { name: 'Your saved call', exact: true });
  const history = reader.locator('details.record-reader-history');
  const toggle = history.locator('summary');
  const visit = history.getByRole('button', { name: /Tried it chilled/ });
  await expect(header.getByText('Drinks · Junmai ginjo', { exact: true })).toBeVisible();
  await expect(edit).toBeVisible();
  await expect(card.getByText('Not again.', { exact: true })).toBeVisible();
  await expect(card.locator('.call-face-would_not_again')).toBeVisible();
  await expect(card.getByText(plum.note, { exact: true })).toBeVisible();
  await expect(visit).toBeVisible();
  const onPhone = (page.viewportSize()?.width ?? Infinity) <= 390;
  if (onPhone) {
    await expect(card).toBeInViewport({ ratio: 1 });
    const beforeHistory = await reader.evaluate((node) => {
      const note = node.querySelector('.record-reader-call')?.getBoundingClientRect();
      const experiences = node.querySelector('.record-reader-history')?.getBoundingClientRect();
      return (
        !!note && !!experiences && note.bottom <= experiences.top && node.scrollWidth <= node.clientWidth
      );
    });
    expect(beforeHistory).toBe(true);
  }
  await reader.getByRole('button', { name: 'Close details', exact: true }).blur();
  await page.mouse.move(0, 0);
  await capture(page, 'plum-reader', info.project.name);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const expandedPosition = await edit.boundingBox();
  await toggle.press('Enter');
  await expect(visit).toBeHidden();
  await expect(card.getByText(plum.note, { exact: true })).toBeVisible();
  if (onPhone) {
    await expect(toggle).toBeInViewport({ ratio: 1 });
    expect((await edit.boundingBox())?.y).toBe(expandedPosition?.y);
  }
  await toggle.blur();
  await capture(page, 'plum-history-closed', info.project.name);
  await toggle.click();
  await visit.click();
  await expect(page).toHaveURL((url) => url.searchParams.get('focus') === 'log:plum-chilled');
  await expect(reader.getByText('Tried it chilled.', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/search\?q=ginjo$/);
  const restored = page.getByRole('link', { name: /Plum Lantern/ });
  await expect(restored).toBeFocused();
  await expect(restored).toBeInViewport({ ratio: 1 });
  await page.goto(`/lists/${list.id}?focus=item:${id}&view=1`);
  await edit.click();
  await expect(reader.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(plum.title);
  expect(archive.writes).toEqual([]);
});

test('search opens saved details without editing and Edit preserves an unfinished draft', async ({
  page,
  archive,
}, info) => {
  archive.items[0].context = {
    ...emptyItemContext,
    recommendedBy: 'Sam',
    fields: [{ name: 'Brand', value: 'Blue Moon' }],
  };
  archive.logs = [
    {
      id: 'visit',
      listId: list.id,
      itemId: 'coffee',
      title: '',
      happenedOn: '2026-10-12',
      note: 'A quiet afternoon.',
      amount: null,
      unit: '',
      sets: null,
      reps: null,
      hasPhoto: false,
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  await page.route('**/api/search?*', (route) =>
    route.fulfill({
      json: {
        results: [
          {
            id: 'coffee',
            kind: 'item',
            listId: list.id,
            listName: list.name,
            title: 'Coffee',
            note: 'PRIVATE NOTE',
          },
        ],
        nextOffset: null,
      },
    }),
  );
  await page.goto('/search?q=coffee');
  await page.locator('#search-item-coffee').click();
  const reader = page.getByRole('dialog', { name: 'Coffee', exact: true });
  await expect(reader.getByRole('textbox')).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Favorite', exact: true })).toHaveCount(0);
  await expect(reader).toContainText('PRIVATE NOTE');
  await reader.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Coffee');
  await page.goBack();
  await expect(reader).toContainText('PRIVATE NOTE');
  await expect(reader).toContainText('Blue Moon');
  await capture(page, 'saved-item', info.project.name);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await reader.getByRole('button', { name: /A quiet afternoon/ }).click();
  const experience = page.getByRole('dialog', { name: 'Coffee', exact: true });
  await expect(experience.getByRole('textbox')).toHaveCount(0);
  await expect(experience).toContainText('A quiet afternoon.');
  await experience.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  const visitEditor = page.locator('.collection-log-dialog');
  await expect(visitEditor.getByRole('textbox', { name: 'Private note optional', exact: true })).toHaveValue(
    'A quiet afternoon.',
  );
  await visitEditor.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(experience.getByRole('textbox')).toHaveCount(0);
  await experience.getByRole('button', { name: 'Close details' }).click();
  await expect(page).toHaveURL(/\/search\?q=coffee$/);
  await expect(page.locator('#search-item-coffee')).toBeFocused();
  expect(archive.writes).toEqual([]);

  // A direct link doesn't carry the original search history.
  await page.goto(`/lists/${list.id}?focus=item:coffee&view=1`);
  await reader.getByRole('button', { name: 'Close details' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/lists/' + list.id && !url.search);
  await editItem(page, 'Coffee');
  const editor = page.getByRole('dialog', { name: 'Coffee', exact: true });
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill('Coffee draft');
  await page.goto(`/lists/${list.id}?focus=item:coffee`);
  await expect(editor.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Coffee draft');
  await page.goto(`/lists/${list.id}?focus=item:coffee&view=1`);
  await expect(reader.getByRole('heading', { name: 'Coffee', exact: true })).toBeVisible();
  await expect(reader.getByRole('textbox')).toHaveCount(0);
  await reader.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(editor.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Coffee draft');
  expect(archive.writes).toEqual([]);
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  const compact = (page.viewportSize()?.width ?? Infinity) <= 680;
  await expect(
    page
      .getByRole('dialog', { name: 'Coffee draft', exact: true })
      .getByText(compact ? 'Changes saved' : 'Saved.', { exact: true }),
  ).toBeVisible();
  expect(archive.items[0].title).toBe('Coffee draft');
});

test('Unfiled opens a newly saved find on the same page and distinguishes View from Edit', async ({
  page,
  archive,
}, info) => {
  archive.inbox = [
    {
      ...inboxPayload.parse({ title: 'An earlier find' }),
      id: '22222222-2222-4222-8222-222222222222',
      revision: 0,
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  const earlierId = archive.inbox[0].id;
  await page.goto('/inbox');
  let release!: () => void;
  const refresh = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/inbox', async (route) => {
    if (route.request().method() === 'GET' && archive.inbox.length > 1) await refresh;
    await route.fallback();
  });
  await page.getByRole('main').getByRole('button', { name: 'Add item', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add item', exact: true });
  await add.getByLabel('Name', { exact: true }).fill('A new find');
  await expect(add.getByRole('group', { name: 'Overall call', exact: true })).toBeVisible();
  await add.getByRole('button', { name: 'Save', exact: true }).click();
  const openSaved = page.locator('.entry-saved').getByRole('link', { name: 'Open', exact: true });
  await openSaved.click();
  try {
    await expect(page.getByRole('status').filter({ hasText: 'Opening saved find…' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Unavailable find', exact: true })).toHaveCount(0);
  } finally {
    release();
  }
  const reader = page.getByRole('dialog', { name: 'A new find', exact: true });
  expect(archive.inbox.find((entry) => entry.title === 'A new find')).toMatchObject({
    decision: null,
    wantToTry: false,
    tried: true,
    memory: null,
  });
  await expect(reader.getByRole('textbox')).toHaveCount(0);
  if (info.project.name === 'desktop') expect((await reader.boundingBox())!.width).toBeLessThanOrEqual(520);
  await capture(page, 'unfiled-reader', info.project.name);
  await reader.getByRole('button', { name: 'Close details' }).click();
  await expect(openSaved).toBeFocused();
  const viewEarlier = page.getByRole('button', { name: /^View An earlier find/ });
  const earlier = page.getByRole('dialog', { name: 'An earlier find', exact: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    await viewEarlier.click();
    await expect(earlier).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`focus=${earlierId}.*view=1`));
    await page.keyboard.press('Escape');
    await expect(earlier).toHaveCount(0);
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(viewEarlier).toBeFocused();
  }
  await page.reload();
  await expect(earlier).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit A new find', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Keep the details.', exact: true });
  await expect(editor.getByLabel('Name', { exact: true })).toHaveValue('A new find');
  await editor.getByRole('button', { name: 'Close find' }).click();
  await expect(page.getByRole('button', { name: 'Edit A new find', exact: true })).toBeFocused();
  archive.items[1].type = '';
  await page.goto(`/lists/${list.id}?focus=item:tea&view=1`);
  const nameOnly = page.getByRole('dialog', { name: 'Tea', exact: true });
  await expect(nameOnly.getByRole('button', { name: 'Add experience', exact: true })).toBeVisible();
  await expect(nameOnly.getByRole('heading', { name: /^Experiences/ })).toHaveCount(0);
  if (info.project.name === 'desktop') expect((await nameOnly.boundingBox())!.width).toBeLessThanOrEqual(520);
  expect(archive.writes.filter((write) => write.path === '/inbox')).toHaveLength(1);
  expect(archive.writes).toHaveLength(1);
});

test('phone collection reader keeps the filtered scroll position and saves opinions explicitly', async ({
  page,
  archive,
}, info) => {
  test.skip((page.viewportSize()?.width ?? Infinity) > 680, 'The collection reader opens on phones.');
  const plum = {
    ...item,
    id: 'plum',
    title: 'Plum Lantern',
    type: 'Junmai ginjo',
    note: 'Too sweet for me.',
    decision: 'would_not_again' as const,
    logCount: 2,
  };
  const visit: Log = {
    id: 'plum-chilled',
    listId: list.id,
    itemId: plum.id,
    title: '',
    happenedOn: '2026-12-02',
    note: 'Tried it chilled.',
    amount: null,
    unit: '',
    sets: null,
    reps: null,
    hasPhoto: false,
    createdAt: 1,
    updatedAt: 1,
  };
  archive.items = [
    plum,
    ...Array.from({ length: 18 }, (_, i) => ({
      ...plum,
      id: `drink-${i}`,
      title: `${i < 9 ? 'Kumo' : 'Snow Peak'} ${i + 1}`,
      note: '',
      logCount: 0,
    })),
    { ...item, id: 'cedar', title: 'Cedar Junmai', type: 'Junmai', decision: 'would_not_again' },
    { ...item, id: 'moon', title: 'Moon Rabbit', type: 'Junmai ginjo' },
  ];
  archive.logs = [visit, { ...visit, id: 'plum-first', happenedOn: '2026-11-21', note: 'First taste.' }];
  Object.assign(archive.list, { name: 'Drinks', rankedIds: [], itemCount: archive.items.length });
  const fromCaptureLink = info.project.name === 'narrow';
  await page.goto(`/lists/${list.id}${fromCaptureLink ? '?capture=1' : ''}`);
  if (fromCaptureLink) await expect(page.getByRole('textbox', { name: 'Add a name' })).toBeFocused();
  const filters = page.getByRole('button', { name: /^Filters/ });
  await filters.click();
  const filterSheet = page.getByRole('dialog', { name: 'Collection filters', exact: true });
  await filterSheet.getByRole('combobox', { name: 'Type', exact: true }).selectOption(plum.type);
  await filterSheet.getByRole('button', { name: 'Show results', exact: true }).click();
  const notAgain = page
    .getByRole('group', { name: 'Filter by personal call' })
    .getByRole('button', { name: /^Not again/ });
  await notAgain.click();
  const chip = page.getByRole('button', { name: 'Remove Junmai ginjo filter', exact: true });
  const row = page.getByRole('button', { name: /^Plum Lantern Junmai ginjo/ });
  await expect(row).toBeVisible();
  await row.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  const position = await page.evaluate(() => window.scrollY);
  expect(position).toBeGreaterThan(0);
  await row.tap();

  const reader = page.getByRole('dialog', { name: plum.title, exact: true });
  const card = reader.getByRole('complementary', { name: 'Your saved call', exact: true });
  const change = card.getByRole('button', { name: 'Change opinion', exact: true });
  const close = reader.getByRole('button', { name: 'Close details', exact: true });
  const history = reader.locator('.record-reader-history');
  const savedVisit = history.getByRole('button', { name: /Tried it chilled/ });
  await expect(reader.getByText('Drinks · Junmai ginjo', { exact: true })).toBeVisible();
  await expect(card.getByText(plum.note, { exact: true })).toBeVisible();
  await expect(card.getByText('Not again.', { exact: true })).toBeVisible();
  await expect(savedVisit).toBeVisible();
  await expect(card).toBeInViewport({ ratio: 1 });
  await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');
  await page.mouse.move(2, 350);
  await page.mouse.wheel(0, 300);
  expect(await page.evaluate(() => window.scrollY)).toBe(position);
  await close.blur();
  await capture(page, 'collection-plum', info.project.name);
  await history.locator('summary').click();
  await expect(savedVisit).toBeHidden();
  await history.locator('summary').click();
  await expect(savedVisit).toBeVisible();
  await change.tap();
  const editor = card.getByRole('region', { name: 'Change opinion', exact: true });
  const meh = editor.getByRole('button', { name: 'Meh', exact: true });
  const save = editor.getByRole('button', { name: 'Save opinion', exact: true });
  await expect(editor.getByRole('button', { name: 'Not again', exact: true })).toBeFocused();
  await expect(save).toBeDisabled();
  await meh.tap();
  await expect(card.getByText(plum.note, { exact: true })).toBeVisible();
  await expect(save).toBeInViewport({ ratio: 1 });
  const clear = editor.getByRole('button', { name: 'No opinion', exact: true });
  expect((await clear.boundingBox())?.y).toBe((await save.boundingBox())?.y);
  expect(await reader.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await capture(page, 'collection-change-opinion', info.project.name);
  await editor.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(change).toBeFocused();
  await expect(card.getByText('Not again.', { exact: true })).toBeVisible();
  await change.tap();
  await editor.getByRole('button', { name: 'Favorite', exact: true }).tap();
  await close.tap();
  await expect(reader).toHaveCount(0);
  await expect(row).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(position);
  await expect(chip).toBeVisible();
  await expect(notAgain).toHaveAttribute('aria-pressed', 'true');
  await capture(page, 'collection-restored-scroll', info.project.name);
  expect(archive.writes).toEqual([]);

  await row.tap();
  await expect(reader).toBeVisible();
  await page.goBack();
  await expect(reader).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(position);
  await row.tap();
  await savedVisit.tap();
  await expect(page).toHaveURL((url) => url.searchParams.get('focus') === 'log:plum-chilled');
  await close.tap();
  await expect(reader).toHaveCount(0);
  await expect(row).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(position);

  await page.route(
    '**/api/items/plum',
    (route) => route.fulfill({ status: 503, json: { message: 'Couldn’t save your opinion. Try again.' } }),
    { times: 1 },
  );
  await row.tap();
  await change.tap();
  await meh.tap();
  await save.tap();
  await expect(editor.getByRole('alert')).toHaveText('Couldn’t save your opinion. Try again.');
  await expect(meh).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByText('Not again.', { exact: true })).toBeVisible();
  await save.tap();
  await expect(card.getByText('Meh.', { exact: true })).toBeVisible();
  await expect(card.getByText(plum.note, { exact: true })).toBeVisible();
  await expect(savedVisit).toBeVisible();
  await close.tap();
  await expect(reader).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(filters).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(position);
  await expect(chip).toBeVisible();
  await expect(notAgain).toHaveAttribute('aria-pressed', 'true');
  expect(archive.writes).toEqual([{ path: '/items/plum', body: { decision: 'meh' } }]);
});

test('old activity links lead to the export instructions', async ({ page, archive }) => {
  archive.list = { ...archive.list, kind: 'activity', name: 'Gym' };
  await page.goto('/lists/' + archive.list.id);
  await expect(page.getByRole('heading', { name: 'Archived activity' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Download your records/ })).toHaveAttribute(
    'href',
    '/settings#downloads',
  );
  await expect(page.getByRole('button', { name: /Start workout/ })).toHaveCount(0);
});
test('slow page code keeps navigation available and a failed page offers a way home', async ({
  page,
  archive,
}) => {
  let release!: () => void;
  let requested!: () => void;
  const arrived = new Promise<void>((resolve) => {
    requested = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/SettingsPage-*.js', async (route) => {
    requested();
    await gate;
    await route.abort('failed');
  });
  await page.goto('/settings', { waitUntil: 'commit' });
  try {
    await arrived;
    await expect(
      page.getByRole('link', { name: 'Home', exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByText('Opening Worth…', { exact: true })).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByRole('heading', { name: 'Couldn’t open this page.', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back to Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your journal.', exact: true })).toBeVisible();
  expect(archive.writes).toEqual([]);
});

test('an Unfiled reading keeps the saved note, reaction and repeat action separate', async ({
  page,
  archive,
}) => {
  const entry = {
    ...inboxPayload.parse({
      title: 'The Summer Book',
      type: 'Book',
      wantToTry: true,
      note: 'For the train.',
    }),
    id: crypto.randomUUID(),
    revision: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  archive.inbox.push(entry);
  await page.route('**/api/inbox/' + entry.id + '/visits', async (route) => {
    const request = route.request(),
      body = request.postDataJSON();
    expect(request.headers()['idempotency-key']).toBeTruthy();
    expect(body).toMatchObject({
      expectedRevision: 0,
      note: 'Perfect for Sunday.',
      context: { reaction: 'favorite', version: 'Paperback' },
      useAsOverall: false,
    });
    Object.assign(entry, {
      wantToTry: false,
      tried: true,
      revision: 1,
      visits: [
        {
          id: crypto.randomUUID(),
          createdAt: Date.now(),
          photo: null,
          happenedOn: body.happenedOn,
          note: body.note,
          context: body.context,
        },
      ],
    });
    await route.fulfill({ status: 201, json: { entry } });
  });
  await page.goto('/inbox?focus=' + entry.id + '&view=1');
  const reader = page.getByRole('dialog', { name: entry.title, exact: true });
  await reader.getByRole('button', { name: 'I tried it' }).click();
  const review = page.getByRole('dialog', { name: 'How was the book?' });
  await review.getByRole('button', { name: 'Add a reading' }).click();
  await review.getByRole('button', { name: 'Favorite', exact: true }).click();
  await review.getByRole('textbox', { name: 'New note optional', exact: true }).fill('Perfect for Sunday.');
  await review.locator('summary').filter({ hasText: 'Format' }).click();
  await review.getByLabel('Format', { exact: true }).fill('Paperback');
  await review.getByRole('button', { name: 'Save reading' }).click();
  await expect(reader.getByText('For the train.', { exact: true })).toBeVisible();
  await expect(reader.locator('.memo')).toHaveText('Perfect for Sunday.');
  await reader.getByRole('button', { name: 'Read again' }).click();
  const again = page.getByRole('dialog', { name: 'Read again', exact: true });
  await expect(again.getByRole('textbox', { name: 'New note optional', exact: true })).toHaveValue('');
  await again.getByRole('button', { name: 'Back to item' }).click();
  await expect(reader).toBeVisible();
  expect(entry.decision).toBeNull();
});

test('an original visit link opens its dated row and preserves its own editor', async ({
  page,
  archive,
}, info) => {
  const id = crypto.randomUUID();
  const entry = {
    ...inboxPayload.parse({
      title: 'Riverside library',
      note: 'No seats in the afternoon.',
      decision: 'favorite',
      memory: { happenedOn: '2025-02-04', reaction: 'meh' },
    }),
    id,
    revision: 2,
    createdAt: Date.now() - 1000,
    updatedAt: Date.now(),
    visits: [
      {
        id: crypto.randomUUID(),
        createdAt: Date.now(),
        happenedOn: '2025-02-20',
        note: 'A window table',
        photo: null,
        context: { reaction: 'favorite' as const, location: '', order: '', version: '' },
      },
    ],
  };
  archive.inbox.push(entry);
  await page.goto('/inbox?focus=' + id + '&view=1&visit=' + id);
  const reader = page.getByRole('dialog', { name: entry.title, exact: true });
  const original = reader.locator('details.unfiled-moment').filter({ hasText: 'Original entry' });
  await expect(
    reader.locator('.record-reader-history h3').filter({ hasText: 'Experiences 2' }),
  ).toBeVisible();
  const heading = original.locator(':scope > summary');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(heading).toContainText('Meh');
  await expect(original.locator(':scope > div').getByText(entry.note, { exact: true })).toBeVisible();
  await expect(reader.getByRole('complementary', { name: 'Your saved call' })).not.toContainText(entry.note);
  await expect(original.getByText('Visit details')).toHaveCount(0);
  await expect(reader.locator('time')).toHaveCount(2);
  await expect(reader.locator('time').first()).toHaveAttribute('datetime', '2025-02-20');
  await expect(page.locator('button.wu-read').filter({ hasText: entry.title })).toContainText('2 entries');
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/unfiled-reader-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  await heading.click();
  await expect(heading.getByText(entry.note, { exact: true })).toBeVisible();
  await reader.getByRole('button', { name: /Edit original entry/ }).click();
  const editor = page.getByRole('dialog', { name: 'Keep the details.', exact: true });
  await expect(editor.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(entry.title);
  expect(archive.writes).toHaveLength(0);
});

test('a filtered visit opens its own history row and can be edited without changing the find', async ({
  page,
  archive,
}, info) => {
  const visit = {
    id: crypto.randomUUID(),
    happenedOn: '2025-11-03',
    createdAt: Date.now(),
    note: 'Forgot the spoon',
    photo: null,
    context: { reaction: 'meh' as const, location: 'Queens', version: '', order: 'Cortado' },
  };
  const entry = {
    ...inboxPayload.parse({ title: 'Garden café', decision: 'favorite', note: 'Our corner table' }),
    id: crypto.randomUUID(),
    revision: 2,
    createdAt: Date.now() - 1000,
    updatedAt: Date.now(),
    visits: [visit],
  };
  archive.inbox.push(entry);
  await page.route('**/api/search?**', async (route) => {
    const filters = new URL(route.request().url()).searchParams;
    const found =
      filters.get('location') === 'Queens' &&
      filters.get('basis') === 'visit' &&
      filters.get('from') === '2025-11-01';
    await route.fulfill({
      json: {
        results: found
          ? [
              {
                kind: 'inbox',
                id: entry.id,
                visitId: visit.id,
                title: entry.title,
                detail: visit.note,
                location: visit.context.location,
                date: visit.happenedOn,
                visitReaction: true,
                decision: visit.context.reaction,
                listId: '',
                listName: 'Inbox',
                itemId: null,
              },
            ]
          : [],
        nextOffset: null,
      },
    });
  });
  await page.route('**/api/inbox/' + entry.id + '/visits/' + visit.id, async (route) => {
    expect(route.request().method()).toBe('PUT');
    const change = route.request().postDataJSON();
    expect(change).toEqual({
      expectedRevision: 2,
      happenedOn: visit.happenedOn,
      note: 'Bring a spoon',
      reaction: 'meh',
    });
    visit.note = change.note;
    entry.revision++;
    await route.fulfill({ json: { entry } });
  });
  await page.goto('/search');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Search filters' });
  await sheet.getByLabel('Apply call to').selectOption('visit');
  await sheet.getByLabel('Location', { exact: true }).fill('Queens');
  await sheet.getByLabel('From', { exact: true }).fill('2025-11-01');
  await sheet.getByRole('button', { name: 'Show results' }).click();
  const match = page.getByRole('link', { name: /Garden café/ });
  await expect(match).toBeVisible();
  const filteredSearch = page.url();
  await match.click();
  await expect(page).toHaveURL((url) => url.searchParams.get('visit') === visit.id);
  const reader = page.getByRole('dialog', { name: entry.title, exact: true });
  await expect(reader.locator('.unfiled-moment')).toHaveAttribute('open');
  await reader.getByRole('button', { name: 'Close details' }).click();
  await expect(page).toHaveURL(filteredSearch);
  await expect(match).toBeFocused();
  await match.press('Enter');
  await expect(reader.locator('.unfiled-moment')).toHaveAttribute('open');
  await reader.getByRole('button', { name: /Edit visit from/ }).click();
  const editor = page.getByRole('dialog', { name: 'Edit visit', exact: true });
  await expect(editor.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await expect(editor.getByRole('button', { name: 'Save changes' })).toBeInViewport({ ratio: 1 });
  expect(await editor.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(reader).toBeVisible();
  await reader.getByRole('button', { name: /Edit visit from/ }).click();
  await expect(editor.getByLabel('Visit date')).toHaveValue(visit.happenedOn);
  await editor.getByRole('textbox', { name: 'Private note' }).fill('Bring a spoon');
  await capture(page, 'edit-unfiled-visit', info.project.name);
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).toHaveCount(0);
  await expect(reader.locator('.memo')).toHaveText('Bring a spoon');
  await expect(reader.getByText('Our corner table', { exact: true })).toBeVisible();
  expect(entry.decision).toBe('favorite');
});

test('editing a find from Home returns to the updated reader and the same search draft', async ({
  page,
  archive,
}, info) => {
  await page.goto('/');
  const search = page.locator('#home-search');
  await search.fill('quiet spots');
  const row = page.getByRole('region', { name: 'Recently saved' }).getByRole('link', { name: /Bookshop/ });
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add item', exact: true });
  await add.getByLabel('Name', { exact: true }).fill('Bookshop');
  await add.getByRole('button', { name: 'Save', exact: true }).click();
  const notice = page.locator('.entry-saved');
  await notice.getByRole('link', { name: 'Open', exact: true }).click();
  const original = page.getByRole('dialog', { name: 'Bookshop', exact: true });
  const editor = page.getByRole('dialog', { name: 'Keep the details.', exact: true });
  await original.getByRole('button', { name: 'Edit', exact: true }).click();
  await editor.getByRole('button', { name: 'Close find', exact: true }).click();
  await expect(original).toBeVisible();
  await expect(original.getByText('Changes saved')).toHaveCount(0);
  expect(archive.writes).toHaveLength(1);
  await expect(notice).toContainText('Undo');
  await original.getByRole('button', { name: 'Edit', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Name', exact: true }).fill('Corner Bookshop');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  const saved = page.getByRole('dialog', { name: 'Corner Bookshop', exact: true });
  await expect(saved.getByText('Changes saved', { exact: true })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: process.env.WORTH_CHOICES_QA + '/edit-return-' + info.project.name + '.png',
      animations: 'disabled',
    });
  }
  await saved.getByRole('button', { name: 'Close details' }).click();
  await expect(row).toBeFocused();
  await expect(notice).toHaveCount(0);
  await expect(row).toContainText('Corner Bookshop');
  await expect(search).toHaveValue('quiet spots');
  await row.click();
  await expect(saved).toBeVisible();
  await expect(saved.getByText('Changes saved')).toHaveCount(0);
});

test('a saved edit updates the current pick without drawing again', async ({ page, archive }) => {
  let draws = 0;
  await page.route('**/api/memories?*', (route) => {
    if (new URL(route.request().url()).searchParams.get('pick')) draws++;
    const coffee = archive.items[0];
    const record = {
      kind: 'saved',
      id: coffee.id,
      itemId: coffee.id,
      listId: list.id,
      listName: list.name,
      title: coffee.title,
      note: coffee.note,
      type: coffee.type,
      date: '2025-01-02',
      reaction: coffee.decision,
      hasPhoto: false,
      location: '',
      order: '',
    };
    return route.fulfill({ json: { records: [record], total: 1, nextOffset: null } });
  });
  await page.goto('/choose');
  await page.getByRole('button', { name: 'Pick for me', exact: true }).click();
  const picks = page.getByRole('region', { name: 'Your picks' });
  await picks.getByRole('link', { name: 'Coffee', exact: true }).click();
  await page.locator('.record-reader').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Iced coffee');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const reader = page.getByRole('dialog', { name: 'Iced coffee', exact: true });
  await expect(reader.getByText('Changes saved', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picks.getByRole('link', { name: 'Iced coffee', exact: true })).toBeFocused();
  expect(draws).toBe(1);
});
