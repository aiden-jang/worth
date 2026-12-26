import { mkdir } from 'node:fs/promises';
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

test('private review keeps photos and monthly links usable at narrow widths', async ({
  page,
  archive,
}, info) => {
  const photo = '/api/items/coffee/photo';
  await page.route('**' + photo, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="teal"/></svg>',
    }),
  );
  await page.route('**/api/year-review?*', (route) =>
    route.fulfill({
      json: {
        year: '2024',
        years: ['2024'],
        saved: 2,
        favorites: 2,
        visits: 2,
        months: [
          {
            month: '2024-02',
            saved: 2,
            favorites: 2,
            visits: 2,
            highlight: {
              kind: 'saved',
              id: 'coffee',
              listId: list.id,
              itemId: 'coffee',
              date: '2024-02-29',
              title: 'Coffee',
              note: 'A private note',
              hasPhoto: true,
            },
          },
        ],
        finds: [
          { id: 'coffee', listId: list.id, title: 'Coffee', photo },
          { id: 'tea', listId: list.id, title: 'Jasmine tea' },
        ],
        mostVisited: { id: 'coffee', listId: list.id, title: 'Coffee', visits: 2, photo },
      },
    }),
  );
  await page.goto('/patterns?view=year&year=2024');
  await expect(page.locator('.year-slip img')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Jasmine tea' })).toBeVisible();
  const february = page.getByRole('button', { name: 'February, 2 saved, 2 visits' });
  await expect(page.getByRole('button', { name: 'January, 0 saved, 0 visits' })).toBeDisabled();
  await february.click();
  await expect(page.locator('#month-2024-02')).toBeFocused();
  await page.getByText('Month by month').click();
  await expect(page.locator('#month-2024-02')).toBeHidden();
  await page.getByText('Month by month').click();
  await expect(page.getByRole('link', { name: /Coffee.*Feb 29.*A private note/ })).toHaveAttribute(
    'href',
    `/lists/${list.id}?focus=item:coffee&view=1`,
  );
  await expect(page.getByRole('link', { name: 'February · 2 visits' })).toBeVisible();
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/year-highlights-${info.project.name}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  // The same item appears as Most revisited, a Favorite, and a monthly highlight.
  const highlight = page.getByRole('link', { name: /Coffee.*Feb 29.*A private note/ });
  const month = page.getByRole('link', { name: 'February · 2 visits' });
  await highlight.click();
  const reader = page.getByRole('dialog', { name: 'Coffee', exact: true });
  await reader.getByRole('button', { name: 'Close details' }).click();
  await expect(page).toHaveURL(/view=year&year=2024$/);
  await expect(highlight).toBeFocused();
  await expect(highlight).toBeInViewport({ ratio: 1 });
  await month.click();
  await expect(page).toHaveURL(/remember\?mode=visits&from=2024-02-01&to=2024-02-29$/);
  await page.goBack();
  await expect(month).toBeFocused();
  await expect(page.getByLabel('Review year')).toHaveValue('2024');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Preview share' }).click();
  await expect(page.locator('.year-slip')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Share preview' }).getByRole('img')).toHaveAttribute(
    'src',
    /^data:image\/png/,
  );
  expect(archive.writes).toHaveLength(0);
});
