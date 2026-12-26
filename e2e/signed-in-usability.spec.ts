import { test, expect, list } from './fixtures';

test('a short query can be cleared without losing the active call', async ({ page, archive }) => {
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { results: [], nextOffset: null } }));
  await page.goto('/search?q=X&call=favorite');
  await page.getByRole('button', { name: 'Clear text and keep filters' }).click();
  await expect(page.getByLabel('Search your archive', { exact: true })).toBeFocused();
  await expect(page).toHaveURL(/search\?call=favorite$/);
  await expect(page.getByRole('button', { name: 'Experiences', exact: true })).toBeVisible();
  expect(archive.writes).toHaveLength(0);
});

test('a search reader can change and clear the overall call and return to the results', async ({
  page,
  archive,
}) => {
  await page.route('**/api/search?*', (route) =>
    route.fulfill({
      json: {
        results: [
          {
            kind: 'item',
            id: 'coffee',
            title: 'Coffee',
            listId: list.id,
            listName: list.name,
            detail: 'Morning',
            decision: archive.items[0].decision,
          },
        ],
        nextOffset: null,
      },
    }),
  );
  await page.goto('/search?q=Coffee');
  const result = page.locator('.discovery-result').first();
  await result.click();
  const reader = page.getByRole('dialog', { name: 'Coffee', exact: true });
  const action = (name: string) => reader.getByRole('button', { name, exact: true });
  await action('Change opinion').click();
  await expect(action('Favorite')).toBeFocused();
  await action('Meh').click();
  await action('Save opinion').click();
  await expect(reader.getByText('Meh.', { exact: true })).toBeVisible();
  await expect(action('Change opinion')).toBeFocused();
  await action('Change opinion').click();
  await expect(action('Meh')).toBeFocused();
  await action('No opinion').click();
  await action('Save opinion').click();
  await expect(reader.getByText('Undecided.', { exact: true })).toBeVisible();
  await expect(action('Change opinion')).toBeFocused();
  await action('Change opinion').click();
  await expect(action('No opinion')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(action('Change opinion')).toBeFocused();
  expect(archive.items[0]).toMatchObject({ decision: null, note: 'PRIVATE NOTE' });
  await page.goBack();
  await expect(result).toBeFocused();
});

test('Discover leads with capture when there are no saved choices', async ({ page, archive }) => {
  await page.route('**/api/memories?*', (r) =>
    r.fulfill({ json: { records: [], total: 0, nextOffset: null } }),
  );
  await page.goto('/choose');
  const add = page.getByRole('button', { name: 'Add your first item' });
  await expect(add).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pick for me', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Compare', exact: true })).toHaveCount(0);
  await add.click();
  await expect(page.getByRole('dialog', { name: 'Add item' })).toBeVisible();
  expect(archive.writes).toHaveLength(0);
});
test('Unfiled ratings use the current revision and keep the original experience', async ({
  page,
  archive,
}) => {
  const { inboxPayload } = await import('../src/shared/inbox');
  const memory = { happenedOn: '2025-02-03', reaction: 'meh' as const };
  archive.inbox = [
    {
      ...inboxPayload.parse({ title: 'Paper moon', note: 'With friends', decision: 'favorite', memory }),
      id: crypto.randomUUID(),
      revision: 2,
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  await page.goto('/inbox');
  await page.locator('.wu-read').first().click();
  const reader = page.getByRole('dialog', { name: 'Paper moon' });
  await reader.getByRole('button', { name: 'Change opinion' }).click();
  await reader.getByRole('button', { name: 'Not again', exact: true }).click();
  await reader.getByRole('button', { name: 'Save opinion' }).click();
  await expect(reader.getByText('Not again.', { exact: true })).toBeVisible();
  expect(archive.inbox[0]).toMatchObject({
    revision: 3,
    decision: 'would_not_again',
    note: 'With friends',
    memory,
  });
});
