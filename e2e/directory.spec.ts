import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, list } from './fixtures';
async function capture(page: Page, name: string, project: string) {
  const directory =
    process.env.WORTH_DIRECTORY_QA || (name === 'directory-filtered' && process.env.WORTH_CHOICES_QA);
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${directory}/${name}-${project}.png`, animations: 'disabled' });
}

test('a single collection stays compact and its entire card opens the saved list', async ({
  page,
  archive,
}, info) => {
  archive.list.name = 'Drinks';
  archive.list.rankedCount = 0;
  archive.list.updatedAt = Date.now() - 86400000;
  await page.goto('/lists');
  await expect(page.getByRole('heading', { name: 'Collections', exact: true, level: 1 })).toBeVisible();
  const card = page.locator('.collection-directory-card');
  await expect(card).toHaveCount(1);
  await expect(page.getByRole('searchbox', { name: 'Find a collection', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Order collections', exact: true })).toHaveCount(0);
  await expect(card.getByText('2 items', { exact: true })).toBeVisible();
  await expect(card.locator('.collection-directory-signals')).toContainText('1 favorite');
  await expect(card).toHaveAttribute('data-folder', 'sage');
  await expect(card.locator('.directory-artwork img')).toHaveAttribute(
    'src',
    '/art/starter-covers/drinks-v2.svg',
  );
  const bounds = await card.boundingBox();
  expect(bounds!.height).toBeLessThan(240);
  expect(bounds!.y + bounds!.height).toBeLessThan(page.viewportSize()!.height - 80);
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations,
  ).toEqual([]);
  await capture(page, 'sparse', info.project.name);
  await card.focus();
  await expect(card).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/lists/${list.id}$`));
  expect(archive.writes).toHaveLength(0);
});

test('a larger directory keeps search and ordering reachable across archive changes and saved filters', async ({
  page,
  archive,
}, info) => {
  archive.list.name = 'Drinks';
  archive.extraLists = [
    ...['Movies', 'Places', 'Cars'].map((name, index) => ({
      ...structuredClone(list),
      id: crypto.randomUUID(),
      name,
      itemCount: index + 3,
      rankedCount: 0,
      favoriteCount: 0,
      rankedIds: [],
    })),
    {
      ...structuredClone(list),
      id: crypto.randomUUID(),
      name: 'Gym',
      kind: 'activity',
      logCount: 6,
      itemCount: 0,
      rankedCount: 0,
      favoriteCount: 0,
      rankedIds: [],
    },
  ];
  await page.goto('/lists');
  const search = page.getByRole('searchbox', { name: 'Find a collection', exact: true });
  const order = page.getByRole('combobox', { name: 'Order collections', exact: true });
  await expect(search).toBeVisible();
  await expect(order).toBeVisible();
  await expect(page.locator('.collection-directory-card')).toHaveCount(4);
  const columns = await page
    .locator('.collection-directory-grid')
    .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(info.project.name === 'phone' ? 2 : 4);
  await expect(page.getByRole('region', { name: 'Activity' })).toHaveCount(0);
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations,
  ).toEqual([]);
  await capture(page, 'populated', info.project.name);
  await order.selectOption('name');
  await expect(page.locator('.collection-directory-copy strong').first()).toHaveText('Cars');
  await search.fill('Places');
  await expect(page.locator('.collection-directory-card')).toHaveCount(1);
  await expect(page.locator('.directory-count')).toHaveText('1 of 4 collections · 4 items');
  await capture(page, 'directory-filtered', info.project.name);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('link', { name: 'Collections', exact: true }).click();
  await expect(search).toHaveValue('Places');
  await page.reload();
  await expect(search).toHaveValue('');
  await expect(order).toHaveValue('name');
  await search.fill('Places');
  await page.route('**/api/lists?archived=1', (route) =>
    route.fulfill({ json: { lists: [{ ...archive.list, archived: true }] } }),
  );
  await page.getByRole('button', { name: 'Archived', exact: true }).click();
  await expect(search).toHaveValue('Places');
  await expect(page.getByText('No collections match that name.', { exact: true })).toBeVisible();
  await expect(page.locator('.directory-count')).toHaveText('0 of 1 collection · 0 items');
  await page.getByRole('button', { name: 'Clear collection search', exact: true }).click();
  await expect(search).toBeFocused();
  await expect(page.locator('.collection-directory-card')).toHaveCount(1);
  await order.focus();
  await order.selectOption('recent');
  await expect(order).toBeFocused();
  await expect(search).toBeVisible();
  await page.goto('/lists?archived=1');
  await expect(page.locator('.collection-directory-card')).toHaveCount(1);
  await expect(search).toHaveCount(0);
  await capture(page, 'archived', info.project.name);
  const create = page.getByRole('button', { name: 'New collection', exact: true });
  await create.click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('For later');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('For later');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Discard draft', exact: true }).click();
  await expect(create).toBeFocused();
  await expect(page.getByRole('button', { name: 'Archived', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page).toHaveURL(/\/lists\?archived=1$/);
  await page.getByRole('button', { name: 'Current', exact: true }).click();
  await expect(page.locator('.collection-directory-card')).toHaveCount(4);
  expect(archive.writes).toHaveLength(0);
});

test('browser Back and Collections return to the opened folder in a long filtered directory', async ({
  page,
  archive,
}) => {
  archive.list.name = 'Winter notes';
  archive.extraLists = Array.from({ length: 24 }, (_, i) => ({
    ...structuredClone(list),
    id: crypto.randomUUID(),
    name: 'Field notes ' + i,
  }));
  await page.goto('/lists');
  const search = page.getByRole('searchbox', { name: 'Find a collection' });
  const order = page.getByRole('combobox', { name: 'Order collections' });
  await order.selectOption('name');
  await search.fill('notes');
  const folder = page.locator('.collection-directory-card').filter({ hasText: 'Winter notes' });
  const breadcrumb = page.locator('.collection-topbar .back-link');
  for (const action of ['back', 'breadcrumb']) {
    await folder.focus();
    await page.keyboard.press('Enter');
    await expect(breadcrumb).toBeVisible();
    if (action === 'back') await page.goBack();
    else await breadcrumb.click();
    await expect(folder).toBeFocused();
    await expect(folder).toBeInViewport({ ratio: 0.99 });
    await expect(search).toHaveValue('notes');
    await expect(order).toHaveValue('name');
  }
  expect(archive.writes).toHaveLength(0);
});

test('long collection and activity names reflow without clipping', async ({ page, archive }, info) => {
  archive.list.name = 'My collection with a very long name — ' + 'SomethingIWantToRemember'.repeat(4);
  archive.extraLists = [
    {
      ...structuredClone(list),
      id: crypto.randomUUID(),
      name: 'Gym and a long activity name I want to read without clipping',
      kind: 'activity',
      logCount: 6,
    },
  ];
  await page.goto('/lists');
  const viewport = page.viewportSize()!;
  for (const width of [320, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.collection-directory-copy strong')).toHaveText(archive.list.name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      1,
    );
    expect(
      await page
        .locator('.collection-directory-copy')
        .evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
  }
  await page.setViewportSize(viewport);
  await capture(page, 'long-names', info.project.name);
});

test('an empty account keeps collection creation available', async ({ page, archive }, info) => {
  await page.route('**/api/lists', (route) => route.fulfill({ json: { lists: [] } }));
  await page.goto('/lists');
  await expect(page.locator('.collection-directory-card')).toHaveCount(0);
  await expect(page.locator('.starter-intro')).toBeVisible();
  await capture(page, 'empty', info.project.name);
  await page.getByRole('button', { name: 'New collection', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible();
  expect(archive.writes).toHaveLength(0);
});
