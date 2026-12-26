import { itemInput } from '../src/shared/validation';
import { expect, list, test } from './fixtures';

test('collection layout follows navigation in this tab and keeps the same folders', async ({
  page,
  archive,
}) => {
  archive.list.name = 'Drinks';
  archive.extraLists = [{ ...list, id: crypto.randomUUID(), name: 'Books' }];
  await page.goto('/lists');
  const layout = page.getByRole('group', { name: 'Collection layout' });
  const compact = layout.getByRole('button', { name: 'List view' });
  const folders = page.locator('.collection-directory-card');
  await compact.click();
  await expect(compact).toHaveAttribute('aria-pressed', 'true');
  await expect(folders).toHaveCount(2);
  expect((await folders.last().boundingBox())!.y).toBeGreaterThan((await folders.first().boundingBox())!.y);
  const drinks = folders.filter({ hasText: 'Drinks' });
  await drinks.click();
  await expect(page.locator('.collection-banner')).toBeVisible();
  await page.goBack();
  await expect(compact).toHaveAttribute('aria-pressed', 'true');
  await expect(drinks).toBeFocused();
  await page.reload();
  await expect(layout.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'true');
  expect(archive.writes).toHaveLength(0);
});

test('desktop arrows preview across rank groups without changing an opinion', async ({ page, archive }) => {
  test.skip(page.viewportSize()!.width <= 960, 'Small screens use the reader or preview sheet');
  archive.items[1].logCount = 2;
  archive.items[1].lastLoggedOn = '2026-06-18';
  await page.goto('/lists/' + list.id);
  const rows = page.locator('.collection-index-row > button');
  await rows.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.last()).toBeFocused();
  await expect(page.locator('.collection-preview')).toContainText('2 experiences');
  await page.keyboard.press('ArrowUp');
  await expect(rows.first()).toBeFocused();
  await expect(page.locator('.collection-preview')).toContainText('Coffee');
  expect(archive.writes).toHaveLength(0);
});

test('search shortcuts apply ordinary removable filters and return keyboard focus', async ({
  page,
  archive,
}) => {
  archive.list.name = 'Drinks';
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { results: [], nextOffset: null } }));
  await page.goto('/search');
  const quick = page.getByRole('group', { name: 'Quick filters' });
  await quick.getByRole('button', { name: 'Favorites' }).click();
  await expect(page).toHaveURL(/call=favorite/);
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Remove Favorite filter' }).click();
  await page
    .getByRole('region', { name: 'Search in a collection' })
    .getByRole('button', { name: 'Drinks' })
    .click();
  await expect(page.locator('#archive-search')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Remove Drinks filter' })).toBeVisible();
  expect(archive.writes).toHaveLength(0);
});

test('Unfiled filters combine with text and can clear an empty result', async ({ page, archive }) => {
  archive.inbox = ['Black tea', 'Green tea'].map((title, i) => ({
    ...itemInput.parse({ title, wantToTry: i === 1 }),
    id: crypto.randomUUID(),
    revision: 0,
    createdAt: list.updatedAt,
    updatedAt: list.updatedAt,
  }));
  await page.goto('/inbox');
  const filters = page.getByRole('group', { name: 'Filter Unfiled' });
  await filters.getByRole('button', { name: 'Want to try' }).click();
  await expect(page.locator('.wu-read')).toHaveCount(1);
  await expect(page.locator('.wu-read')).toContainText('Green tea');
  await page.getByLabel('Find in Unfiled').fill('Black');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(filters.getByRole('button', { name: 'All finds' })).toBeFocused();
  await expect(page.locator('.wu-read')).toHaveCount(2);
  expect(archive.writes).toHaveLength(0);
});
