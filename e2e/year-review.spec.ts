import { test, expect, list } from './fixtures';

test('Look back keeps private names out of the downloaded recap', async ({ page, archive }) => {
  await page.route('**/api/year-review?*', (route) =>
    route.fulfill({
      json: {
        year: '2024',
        years: ['2024'],
        saved: 1,
        favorites: 1,
        visits: 2,
        months: [{ month: '2024-02', saved: 1, favorites: 1, visits: 2 }],
        finds: [{ id: 'coffee', listId: list.id, title: 'Private coffee' }],
        mostVisited: { id: 'coffee', listId: list.id, title: 'Private coffee', visits: 2 },
      },
    }),
  );
  await page.goto('/patterns?view=year&year=2024');
  await expect(page.getByRole('heading', { name: '2024 in Worth.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'February · 2 visits' })).toHaveAttribute(
    'href',
    '/patterns/remember?mode=visits&from=2024-02-01&to=2024-02-29',
  );
  await page.getByRole('button', { name: 'Preview share' }).click();
  const preview = page.getByRole('region', { name: 'Share preview' });
  await expect(preview).not.toContainText('Private coffee');
  const png = await preview.getByRole('img').getAttribute('src');
  expect(png).toMatch(/^data:image\/png;base64,/);
  const link = preview.getByRole('link', { name: 'Download PNG' });
  expect(await link.getAttribute('href')).toBe(png);
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  expect(download.suggestedFilename()).toBe('worth-2024.png');
  await page.getByRole('button', { name: 'Close preview' }).click();
  await expect(page.getByRole('link', { name: 'Private coffee', exact: true })).toBeVisible();
  expect(archive.writes).toHaveLength(0);
});
