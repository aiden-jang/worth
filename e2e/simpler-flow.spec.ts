import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, item, list, test } from './fixtures';
import { emptyItemContext } from '../src/shared/item-context';
import type { ItemDecision } from '../src/shared/models';

test('create a collection while adding an item and save its call in the same flow', async ({
  page,
  archive,
}, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add item', exact: true });
  await add.getByLabel('Name', { exact: true }).fill('The little ramen place');
  await expect(add.getByRole('group', { name: 'Overall call', exact: true })).toBeVisible();
  await add.getByRole('button', { name: 'Change destination', exact: true }).click();
  await add.getByRole('button', { name: 'Favorite', exact: true }).click();
  await expect(add.getByRole('group', { name: 'Save destination', exact: true })).toBeVisible();
  await add.getByRole('button', { name: 'New collection', exact: true }).click();
  await add.getByLabel('Collection name', { exact: true }).fill('Places');
  await add.getByRole('button', { name: 'Create collection', exact: true }).click();
  await expect(add.getByLabel('Save in')).toHaveValue(list.id);
  await expect(add.getByLabel('Name', { exact: true })).toHaveValue('The little ramen place');
  await expect(add.getByRole('button', { name: 'Favorite', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  if (process.env.WORTH_FLOW_QA) {
    await mkdir(process.env.WORTH_FLOW_QA, { recursive: true });
    await page.screenshot({ path: `${process.env.WORTH_FLOW_QA}/add-${info.project.name}.png` });
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await add.getByRole('button', { name: /^(Quick save|Save item|Save entry|Save)$/ }).click();
  await expect(add).toHaveCount(0);
  expect(archive.list.name).toBe('Places');
  expect(archive.items.at(-1)).toMatchObject({ title: 'The little ramen place', decision: 'favorite' });
  expect(archive.logs).toHaveLength(0);
  const open = page.locator('.entry-saved').getByRole('link', { name: 'Open', exact: true });
  await open.click();
  const reader = page.getByRole('dialog', { name: 'The little ramen place', exact: true });
  await expect(reader.getByText('Saved find · Places', { exact: true })).toBeVisible();
  await expect(reader.getByText('Favorite.', { exact: true })).toBeVisible();
  await reader.getByRole('button', { name: 'Close details', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('direct capture, call filters and a stable preview avoid extra editors', async ({
  page,
  archive,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/lists/${list.id}`);
  await expect(page.getByText('New item options', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Call for new item', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Want to try', exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Filter by personal call', exact: true })).toHaveCount(1);
  const capture = page.getByRole('textbox', { name: 'Add a name', exact: true });
  await capture.fill('A very average tea');
  await expect(
    page
      .getByRole('group', { name: 'Filter by personal call', exact: true })
      .getByRole('button', { name: /^All calls/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.collection-index-row')).toHaveCount(2);
  expect(archive.writes).toEqual([]);
  await page.getByRole('button', { name: 'Quick save', exact: true }).click();
  await expect(capture).toHaveValue('');
  await expect(capture).toBeFocused();
  await expect(page.getByText('New item options', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Call for new item', exact: true })).toHaveCount(0);
  expect(archive.items.at(-1)).toMatchObject({
    title: 'A very average tea',
    decision: null,
    wantToTry: false,
  });
  expect(archive.list.rankedIds).toEqual(['coffee']);
  const filters = page.getByRole('group', { name: 'Filter by personal call', exact: true });
  for (const [label, expected] of [
    ['Favorite', ['Coffee']],
    ['Meh', []],
    ['No call', ['A very average tea', 'Tea']],
  ] as const) {
    await filters.getByRole('button', { name: new RegExp('^' + label) }).click();
    await expect(page.locator('.collection-index-row')).toHaveCount(expected.length);
    await expect(page.locator('.collection-index-row strong')).toHaveText([...expected]);
  }
  await filters.getByRole('button', { name: /^All calls/ }).click();
  const row = page.locator('.collection-index-row > button').filter({ hasText: 'Coffee' });
  const before = await row.boundingBox();
  await row.click();
  const phone = info.project.name === 'phone';
  const preview = phone
    ? page.getByRole('dialog', { name: 'Coffee', exact: true })
    : page.getByRole('region', { name: 'Your call for Coffee', exact: true });
  const change = preview.getByRole('button', { name: 'Change opinion', exact: true });
  const save = preview.getByRole('button', { name: 'Save opinion', exact: true });
  const after = await row.boundingBox();
  expect(after?.x).toBeCloseTo(before!.x, 0);
  expect(after?.width).toBeCloseTo(before!.width, 0);
  if (info.project.name === 'desktop')
    expect((await preview.boundingBox())!.x).toBeGreaterThan(before!.x + before!.width);
  if (phone) await change.click();
  await preview.getByRole('button', { name: 'Not again', exact: true }).click();
  if (phone) await save.click();
  await expect(preview.getByText('Not again.', { exact: true })).toBeVisible();
  expect(archive.items[0].decision).toBe('would_not_again');
  expect(archive.list.rankedIds).toEqual(['coffee']);
  if (phone) await change.click();
  await preview.getByRole('button', { name: phone ? 'No opinion' : 'Not again', exact: true }).click();
  if (phone) await save.click();
  await expect(preview.getByText('Undecided.', { exact: true })).toBeVisible();
  if (process.env.WORTH_FLOW_QA) {
    await mkdir(process.env.WORTH_FLOW_QA, { recursive: true });
    await page.screenshot({ path: `${process.env.WORTH_FLOW_QA}/collection-${info.project.name}.png` });
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a collection preview can open details and return without changing the record', async ({
  page,
  archive,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Phones open the reader directly.');
  archive.items[0].note = 'Try it with oat milk.';
  await page.goto(`/lists/${list.id}`);
  const row = page.getByRole('button', { name: 'Coffee Drink', exact: true });
  await row.click();
  const preview = page.getByRole('region', { name: 'Your call for Coffee', exact: true });
  await expect(preview.getByText(archive.items[0].note, { exact: true })).toBeVisible();
  await preview.getByRole('button', { name: 'View details' }).click();
  const reader = page.getByRole('dialog', { name: 'Coffee', exact: true });
  await expect(reader).toBeVisible();
  await reader.getByRole('button', { name: 'Close details' }).click();
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Close preview' }).click();
  await expect(row).toBeFocused();
  expect(archive.writes).toEqual([]);
});

test('view and search counts agree and active filters clear together', async ({ page, archive }) => {
  archive.items[0].wantToTry = false;
  archive.items[0].decision = 'favorite';
  archive.items[1].wantToTry = true;
  archive.items[1].decision = null;
  await page.goto(`/lists/${list.id}`);
  const views = page.getByRole('group', { name: 'Collection views', exact: true });
  const calls = page.getByRole('group', { name: 'Filter by personal call', exact: true });
  await views.getByRole('button', { name: /^Want to try/ }).click();
  await expect(calls.getByRole('button', { name: 'All calls 1', exact: true })).toBeVisible();
  await expect(calls.getByRole('button', { name: 'Favorite 0', exact: true })).toBeVisible();
  await expect(calls.getByRole('button', { name: 'No call 1', exact: true })).toBeVisible();
  if ((page.viewportSize()?.width ?? Infinity) < 1180) {
    await page.getByRole('button', { name: `Search ${archive.list.name}`, exact: true }).click();
  }
  await page.getByRole('textbox', { name: `Search ${archive.list.name}`, exact: true }).fill('Coffee');
  const active = page.getByRole('region', { name: 'Active filters', exact: true });
  if ((page.viewportSize()?.width ?? Infinity) <= 680) {
    await expect(active.getByRole('status')).toHaveText('0 results');
    await expect(views.getByRole('button', { name: /^Want to try/ })).toHaveAttribute('aria-pressed', 'true');
  } else {
    await expect(active).toContainText('0 results · Search: Coffee · Want to try');
  }
  await expect(calls.getByRole('button', { name: 'All calls 0', exact: true })).toBeVisible();
  await active.getByRole('button', { name: 'Clear all', exact: true }).click();
  await expect(active).toHaveCount(0);
  await expect(calls.getByRole('button', { name: 'All calls 2', exact: true })).toBeVisible();
  await expect(page.locator('.collection-index-row')).toHaveCount(2);
  expect(archive.writes).toEqual([]);
});

test('collection type filters preserve Not again when the Junmai ginjo chip is removed', async ({
  page,
  archive,
}, info) => {
  const drinks: [string, string, string, ItemDecision | null, string][] = [
    ['kumo', 'Kumo Bloom', 'Junmai ginjo', 'favorite', 'Aki House'],
    ['moon', 'Moon Reed', 'Junmai ginjo', 'meh', 'Moon House'],
    ['harbor', 'Harbor Mist', 'Ginjo', 'favorite', 'Aki House'],
    ['plum', 'Plum Lantern', 'Junmai ginjo', 'would_not_again', 'Moon House'],
    ['cedar', 'Cedar Cup', 'Junmai', 'would_not_again', 'Moon House'],
    ['evening', 'Evening Haze', 'Junmai', null, 'Cedar Works'],
  ];
  archive.items = drinks.map(([id, title, type, decision, brand]) => ({
    ...item,
    id,
    title,
    type,
    decision,
    note: id === 'plum' ? 'Too sweet for me.' : '',
    wantToTry: id === 'evening',
    tried: id !== 'evening',
    context: { ...emptyItemContext, fields: [{ name: 'Brand', value: brand }] },
  }));
  Object.assign(archive.list, {
    name: 'Drinks',
    itemCount: 6,
    rankedCount: 3,
    favoriteCount: 2,
    rankedIds: ['kumo', 'moon', 'harbor'],
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/lists/${list.id}`);
  const phone = (page.viewportSize()?.width ?? Infinity) <= 680;
  const trigger = page.getByRole('button', { name: phone ? 'Filters' : /^More filters/ });
  const dialog = page.getByRole('dialog', { name: 'Collection filters', exact: true });
  const fields = phone ? dialog : page.locator('#collection-filters');
  const type = fields.getByRole('combobox', { name: 'Type', exact: true });
  const apply = dialog.getByRole('button', { name: 'Show results', exact: true });
  const rows = page.locator('.collection-index-row');
  const notAgain = page
    .getByRole('group', { name: 'Filter by personal call', exact: true })
    .getByRole('button', { name: /^Not again/ });
  const active = page.getByRole('region', { name: 'Active filters', exact: true });
  const chip = active.getByRole('button', { name: 'Remove Junmai ginjo filter', exact: true });

  async function capture(name: string) {
    if (!process.env.WORTH_COLLECTION_FILTER_QA) return;
    await mkdir(process.env.WORTH_COLLECTION_FILTER_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await page.screenshot({
      path: `${process.env.WORTH_COLLECTION_FILTER_QA}/${name}-${info.project.name}.png`,
    });
  }

  await expect(rows).toHaveCount(6);
  await trigger.click();
  await type.selectOption('Junmai ginjo');
  if (phone) {
    await expect(dialog.getByRole('combobox', { name: 'Brand or maker' })).toHaveValue('');
    await expect(dialog.getByRole('combobox', { name: 'Rank', exact: true })).toHaveValue('all');
    await expect(rows).toHaveCount(6);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(type).toHaveValue('all');
    await type.selectOption('Junmai ginjo');
    await expect(apply).toBeInViewport({ ratio: 1 });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture('filter-sheet');
    await apply.click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(chip).toBeVisible();
  }
  await expect(trigger).toHaveAccessibleName(phone ? 'Filters, 1 active' : 'More filters, 1 active');
  await expect(rows).toHaveCount(3);
  if (phone) {
    if (info.project.name === 'narrow')
      await active.evaluate((region) => region.scrollIntoView({ block: 'center' }));
    await capture('type-filter');
  }
  await notAgain.click();
  await expect(notAgain).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Plum Lantern');
  if (phone) {
    await expect(active.getByRole('status')).toHaveText('1 result');
    if (info.project.name === 'narrow')
      await active.evaluate((region) => region.scrollIntoView({ block: 'center' }));
    await expect(rows).toBeInViewport();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture('type-and-call');
    await chip.click();
    await expect(chip).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(active.getByRole('status')).toHaveText('2 results');
  } else {
    await expect(active).toContainText('1 result · Not again · Type: Junmai ginjo');
    await capture('desktop-inline-filters');
    await type.selectOption('all');
  }
  await expect(notAgain).toHaveAttribute('aria-pressed', 'true');
  await expect(trigger).toHaveAccessibleName(phone ? 'Filters' : 'More filters');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(/Plum Lantern|Cedar Cup/);
  await expect(page.locator('.collection-index')).toContainText('Cedar Cup');
  await expect(page.locator('.collection-index')).toContainText('Plum Lantern');
  if (phone) {
    await rows.last().evaluate((row) => row.scrollIntoView({ block: 'center' }));
    await capture('call-only');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(archive.writes).toEqual([]);
});

test('save with details keeps a draft until an explicit save', async ({ page, archive }) => {
  await page.goto(`/lists/${list.id}`);
  await page.getByRole('textbox', { name: 'Add a name', exact: true }).fill('Iced tea');
  await page.getByRole('button', { name: 'Save with details', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Keep this one.', exact: true });
  await expect(editor.getByLabel('Name', { exact: true })).toHaveValue('Iced tea');
  const noteBox = await editor.getByLabel('Private note', { exact: false }).boundingBox();
  const photoBox = await editor.locator('.draft-photo').boundingBox();
  expect(photoBox!.y).toBeGreaterThan(noteBox!.y + noteBox!.height);
  expect(archive.writes).toEqual([]);
  await editor.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Add a name', exact: true })).toHaveValue('Iced tea');
  await page.getByRole('button', { name: 'Save with details', exact: true }).click();
  await editor.getByRole('button', { name: 'Meh', exact: true }).click();
  await editor.getByLabel('Private note', { exact: false }).fill('Try it iced.');
  await editor.getByRole('button', { name: 'Save item', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Add a name', exact: true })).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Add a name', exact: true })).toBeFocused();
  expect(archive.items.at(-1)).toMatchObject({ title: 'Iced tea', note: 'Try it iced.', decision: 'meh' });
  expect(archive.logs).toHaveLength(0);
  expect(archive.list.rankedIds).toEqual(['coffee']);
});

test('row Trash supports cancel, retry, Undo and a timed recovery notice', async ({ page, archive }) => {
  await page.clock.install();
  await page.goto(`/lists/${list.id}`);
  async function openTrash() {
    await page.getByLabel('More options for Coffee', { exact: true }).click();
    await page.getByRole('button', { name: 'Move to Trash: Coffee', exact: true }).click();
  }
  await openTrash();
  const confirmation = page.getByRole('dialog', { name: 'Move Coffee to Trash?', exact: true });
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).last().click();
  expect(archive.trash).toHaveLength(0);
  await openTrash();
  archive.failAction = true;
  await confirmation.getByRole('button', { name: 'Move to Trash', exact: true }).click();
  await expect(confirmation.getByRole('alert')).toContainText('Could not move');
  await expect(page.getByRole('button', { name: 'Coffee Drink', exact: true })).toHaveCount(1);
  archive.failAction = false;
  await confirmation.getByRole('button', { name: 'Move to Trash', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  const notice = page.getByRole('complementary', { name: 'Deletion recovery', exact: true });
  await expect(notice).toBeVisible();
  await expect(page.getByRole('button', { name: 'Coffee Drink', exact: true })).toHaveCount(0);
  await notice.getByRole('button', { name: 'Undo', exact: true }).focus();
  await page.clock.fastForward(7000);
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Coffee Drink', exact: true })).toBeVisible();
  expect(archive.items[0]).toMatchObject({ note: 'PRIVATE NOTE', decision: 'favorite' });
  expect(archive.list.rankedIds).toEqual([]);
  await openTrash();
  await confirmation.getByRole('button', { name: 'Move to Trash', exact: true }).click();
  await expect(notice).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(6100);
  await expect(notice).toHaveCount(0);
  expect(archive.trash.some((entry) => entry.id === 'coffee')).toBe(true);
});

test('saved banner pauses for interaction and dismisses automatically', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add item', exact: true });
  await add.getByLabel('Name', { exact: true }).fill('Remember this');
  await add.getByRole('button', { name: /^(Quick save|Save item|Save entry|Save)$/ }).click();
  const banner = page.locator('.entry-saved');
  await expect(banner).toBeVisible();
  const open = banner.getByRole('link', { name: 'Open', exact: true });
  await open.click();
  const reader = page.getByRole('dialog', { name: 'Remember this', exact: true });
  await expect(reader).toBeVisible();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(12000);
  await reader.getByRole('button', { name: 'Close details' }).click();
  await expect(open).toBeFocused();
  await banner.getByRole('button', { name: 'Undo', exact: true }).focus();
  await page.clock.fastForward(7000);
  await expect(banner).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(6100);
  await expect(banner).toHaveCount(0);
});

test('a single Home reminder opens in place and returns to the unfinished search', async ({
  page,
  archive,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const favorite = {
    id: item.id,
    itemId: item.id,
    listId: list.id,
    listName: list.name,
    title: item.title,
    date: '2025-01-04',
    kind: 'saved',
    reaction: 'favorite',
    note: 'A window table, just before closing.',
    location: '',
    order: '',
    hasPhoto: false,
  };
  archive.items = [{ ...archive.items[0], note: favorite.note }];
  archive.list.itemCount = archive.items.length;
  await page.route('**/api/overview', (route) =>
    route.fulfill({
      json: {
        lists: [archive.list],
        recent: [
          {
            id: item.id,
            itemId: item.id,
            listId: list.id,
            listName: list.name,
            kind: 'collection',
            recordKind: 'item',
            title: item.title,
            note: favorite.note,
            decision: favorite.reaction,
            happenedOn: null,
            recordedAt: Date.parse(favorite.date),
          },
        ],
        ranked: [],
        favorites: [],
        notAgain: [],
        lastTimes: [],
      },
    }),
  );
  await page.route('**/api/memories?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const records = params.get('call') === 'favorite' ? [favorite] : [];
    return route.fulfill({ json: { records, total: records.length, nextOffset: null } });
  });
  await page.goto('/');
  const reminder = page.getByRole('region', { name: 'Your reminders' });
  const opener = reminder.getByRole('link', { name: item.title, exact: true });
  await expect(opener).toBeVisible();
  await expect(reminder).toContainText('Saved Jan 4, 2025');
  await expect(page.getByRole('region', { name: 'Recently saved' })).toContainText(favorite.note);
  await expect(page.getByRole('button', { name: 'Add your first item' })).toHaveCount(0);
  await expect(reminder.getByRole('button', { name: 'Show another' })).toHaveCount(0);
  const search = page.getByRole('searchbox', { name: 'Find a name, place or note' });
  await search.fill('quiet');
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/solo-home-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  await opener.click();
  const reader = page.getByRole('dialog', { name: item.title, exact: true });
  await expect(reader).toContainText(favorite.note);
  await expect(page).toHaveURL(/\/\?record=coffee&kind=item&list=/);
  await page.goBack();
  await expect(reader).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(search).toHaveValue('quiet');
  await page.goForward();
  await expect(reader).toContainText(favorite.note);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await expect(search).toHaveValue('quiet');
  expect(archive.writes).toHaveLength(0);
});

test('Home rediscovers actual favorites beyond the first page', async ({ page }, info) => {
  await page.addInitScript(() => {
    Math.random = () => 0.98;
  });
  const requests: number[] = [];
  await page.route('**/api/memories?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('call') !== 'favorite')
      return route.fulfill({ json: { records: [], total: 0, nextOffset: null } });
    const offset = Number(params.get('offset') ?? 0);
    requests.push(offset);
    const records = Array.from({ length: 55 }, (_, index) => ({
      id: 'favorite-' + index,
      itemId: 'favorite-' + index,
      listId: list.id,
      listName: list.name,
      title: `Old favorite ${index + 1}`,
      date: '2025-01-01',
      kind: 'saved',
      reaction: 'favorite',
      note: '',
      location: '',
      order: '',
      hasPhoto: false,
    }));
    return route.fulfill({
      json: {
        records: records.slice(offset, offset + 50),
        total: records.length,
        nextOffset: offset + 50 < 55 ? offset + 50 : null,
      },
    });
  });
  await page.goto('/');
  const favorite = page.getByRole('region', { name: 'Your reminders', exact: true });
  await expect(favorite.getByRole('link', { name: 'Old favorite 54', exact: true })).toBeVisible();
  expect(requests).toContain(53);
  await favorite.getByRole('button', { name: 'Show another', exact: true }).click();
  await expect(favorite.getByRole('link', { name: 'Old favorite 55', exact: true })).toBeVisible();
  if (process.env.WORTH_FLOW_QA) {
    await mkdir(process.env.WORTH_FLOW_QA, { recursive: true });
    await page.screenshot({
      path: `${process.env.WORTH_FLOW_QA}/home-${info.project.name}.png`,
      fullPage: true,
    });
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a visible plan can be reviewed in place without a visit date or ranking change', async ({
  page,
  archive,
}, info) => {
  await page.goto(`/lists/${list.id}`);
  await expect(page.getByLabel('Entry options', { exact: true }).locator('..')).not.toHaveAttribute('open');
  await page.getByRole('textbox', { name: 'Add a name', exact: true }).fill('A future tea');
  await page.getByRole('button', { name: 'Save with details', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Keep this one.', exact: true });
  await expect(editor.getByLabel('Name', { exact: true })).toHaveValue('A future tea');
  expect(archive.writes).toEqual([]);
  await editor.getByRole('checkbox', { name: 'Want to try', exact: true }).check();
  await editor.getByRole('button', { name: 'Save item', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Add a name', exact: true })).toHaveValue('');
  const planned = archive.items.at(-1)!;
  expect(planned).toMatchObject({ wantToTry: true, decision: null, logCount: 0 });
  const views = page.getByRole('group', { name: 'Collection views', exact: true });
  await views.getByRole('button', { name: /^Want to try/ }).click();
  await page.getByRole('button', { name: 'A future tea Want to try', exact: true }).click();
  const preview =
    info.project.name === 'phone'
      ? page.getByRole('dialog', { name: 'A future tea', exact: true })
      : page.getByRole('region', { name: 'Your call for A future tea', exact: true });
  await page.route('**/api/items/' + planned.id, (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: { item: planned } }) : route.fallback(),
  );
  await preview.getByRole('button', { name: 'I tried it', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'How was it?' });
  await expect(review.getByText('Your note stays. No dated entry will be added.')).toBeVisible();
  if (process.env.WORTH_FLOW_QA) {
    await mkdir(process.env.WORTH_FLOW_QA, { recursive: true });
    await page.screenshot({ path: `${process.env.WORTH_FLOW_QA}/plan-review-${info.project.name}.png` });
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await review.getByRole('button', { name: 'Meh', exact: true }).click();
  expect(planned.wantToTry).toBe(true);
  await review.getByRole('button', { name: 'Mark as tried' }).click();
  await expect(review).toHaveCount(0);
  await expect(page.locator('.collection-index-row')).toHaveCount(0);
  expect(archive.items.find((item) => item.id === planned.id)).toMatchObject({
    wantToTry: false,
    decision: 'meh',
    logCount: 0,
  });
  expect(archive.logs).toHaveLength(0);
  expect(archive.list.rankedIds).toEqual(['coffee']);
  if (info.project.name === 'phone') await page.keyboard.press('Escape');
  await views.getByRole('button', { name: /^Tried/ }).click();
  await expect(page.locator('.collection-index-row strong')).toHaveText(['Coffee', 'A future tea']);
});

test('Back returns to the same Home search, shortcut and last shelf folder without persisting the draft', async ({
  page,
  archive,
}) => {
  const others = ['Books', 'Films', 'Places'].map((name, i) => ({ ...archive.list, id: 'extra-' + i, name }));
  await page.route('**/api/overview', (route) =>
    route.fulfill({
      json: {
        lists: [...others, archive.list],
        recent: [],
        ranked: [],
        favorites: [],
        notAgain: [],
        lastTimes: [],
      },
    }),
  );
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Find a name, place or note' });
  const folder = page.locator('.home-collection-grid a').last();
  const shortcut = page
    .getByRole('navigation', { name: 'Browse saved choices' })
    .getByRole('link', { name: 'Want to try' });
  await search.fill('quiet table');
  const calendar = page.getByRole('link', { name: 'Calendar', exact: true });
  await calendar.click();
  await expect(page.getByRole('heading', { name: 'Journal calendar.', exact: true })).toBeVisible();
  await page.goBack();
  await expect(calendar).toBeFocused();
  await expect(search).toHaveValue('quiet table');
  await expect(page).toHaveURL(/\/$/);
  await folder.click();
  await expect(page.locator('.collection-topbar .back-link')).toBeVisible();
  await page.goBack();
  await expect(folder).toBeFocused();
  await expect(folder).toBeInViewport({ ratio: 0.99 });
  await expect(search).toHaveValue('quiet table');
  await shortcut.click();
  await expect(page).toHaveURL(/\/choose\?view=want$/);
  await page.goBack();
  await expect(shortcut).toBeFocused();
  await expect(search).toHaveValue('quiet table');
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    'quiet table',
  );
  await search.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('quiet table');
  await page.goBack();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('quiet table');
  await folder.click();
  await expect(page.locator('.collection-topbar .back-link')).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(search).toHaveValue('');
  expect(archive.writes).toHaveLength(0);
});

test('Home mixes reminders while a save refresh keeps the current record', async ({ page, archive }) => {
  // Keep the visit inside the local 30-day window, including when UTC is a day ahead.
  await page.clock.setFixedTime(new Date('2026-10-25T12:00:00Z'));
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  archive.items.push({ ...archive.items[1], id: 'waiting', title: 'Waiting tea', wantToTry: true });
  await page.route('**/api/memories?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const base = {
      itemId: 'coffee',
      listId: list.id,
      listName: list.name,
      note: '',
      location: '',
      order: '',
      hasPhoto: false,
      wantToTry: false,
    };
    const records = [
      {
        ...base,
        id: 'coffee',
        title: 'An old favorite',
        date: '2025-01-01',
        kind: 'saved',
        reaction: 'favorite',
      },
      {
        ...base,
        id: 'waiting',
        itemId: 'waiting',
        title: 'Waiting tea',
        date: '2025-01-02',
        kind: 'saved',
        reaction: null,
        wantToTry: true,
      },
      {
        ...base,
        id: 'visit',
        title: 'A recent visit',
        date: '2026-10-23',
        kind: 'visit',
        reaction: 'meh',
      },
    ];
    if (archive.items.length > 3)
      records.unshift({
        ...base,
        id: 'newer',
        title: 'Another old favorite',
        date: '2025-02-01',
        kind: 'saved',
        reaction: 'favorite',
      });
    const matching = records.filter(
      (record) =>
        (params.get('mode') === 'saved' ? record.kind === 'saved' : record.kind === 'visit') &&
        (!params.get('id') || record.id === params.get('id')) &&
        (!params.get('call') || record.reaction === params.get('call')) &&
        (!params.get('want') || record.wantToTry === (params.get('want') === '1')) &&
        (!params.get('from') || record.date >= params.get('from')!) &&
        (!params.get('to') || record.date <= params.get('to')!),
    );
    return route.fulfill({ json: { records: matching, total: matching.length, nextOffset: null } });
  });
  await page.goto('/');
  const reminder = page.getByRole('region', { name: 'Your reminders', exact: true });
  await expect(reminder.getByRole('link', { name: 'An old favorite', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Memory shelf', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add item', exact: true });
  await add.getByRole('button', { name: 'Change destination', exact: true }).click();
  await add.getByLabel('Save in').selectOption(list.id);
  await add.getByLabel('Name', { exact: true }).fill('A new name');
  await add.getByRole('button', { name: /^(Quick save|Save item|Save entry|Save)$/ }).click();
  await expect(add).toHaveCount(0);
  await expect(reminder).toHaveAttribute('aria-busy', 'false');
  await expect(reminder.getByRole('link', { name: 'An old favorite', exact: true })).toBeVisible();
  await reminder.getByRole('button', { name: 'Show another', exact: true }).click();
  await expect(reminder.getByRole('link', { name: 'Waiting tea', exact: true })).toBeVisible();
  await expect(reminder.getByRole('button', { name: 'I tried it', exact: true })).toBeVisible();
  const link = page.getByRole('link', { name: 'View all', exact: true });
  await link.click();
  await expect(page.locator('.collection-directory-card')).toBeVisible();
  await page.goBack();
  await expect(link).toBeFocused();
  await expect(reminder.getByRole('link', { name: 'Waiting tea', exact: true })).toBeVisible();
  await reminder.getByRole('button', { name: 'Show another', exact: true }).click();
  await expect(reminder.getByRole('link', { name: 'A recent visit', exact: true })).toBeVisible();
  await expect(reminder.getByText('Your call this time: Meh.', { exact: true })).toBeVisible();
});
