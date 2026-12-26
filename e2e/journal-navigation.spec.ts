import { test, expect, list } from './fixtures';

test('phone landing shows the full rating control before scrolling', async ({ page, archive }, info) => {
  test.skip(info.project.name !== 'phone');
  archive.signedIn = false;
  await page.goto('/');
  const ticket = page.getByRole('group', { name: 'Example call for Cold brew' });
  await expect(ticket).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [375, 667],
    [390, 780],
    [430, 932],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ['Favorite', 'Meh', 'Not again']) {
      const button = ticket.getByRole('button', { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test('the landing ticket and local example edit one call without saving it', async ({ page, archive }) => {
  archive.signedIn = false;
  await page.goto('/');
  const ticket = page.getByRole('group', { name: 'Example call for Cold brew' });
  const favorite = ticket.getByRole('button', { name: 'Favorite' });
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Open Drinks example' }).click();
  const slip = page.getByRole('region', { name: 'Your call for Cold brew' });
  await expect(slip.getByText('Favorite.', { exact: true })).toBeVisible();
  await slip.getByRole('button', { name: 'Favorite' }).click();
  await expect(ticket.getByText('Undecided.')).toBeVisible();
  await expect(favorite).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(ticket.getByRole('button', { name: 'Meh' })).toHaveAttribute('aria-pressed', 'true');
  expect(archive.writes).toEqual([]);
});

test('Go to filters pages and collections, supports keys and restores focus', async ({
  page,
  archive,
}, info) => {
  await page.goto('/');
  const phone = info.project.name === 'phone';
  const menu = page.getByRole('button', { name: 'Open navigation' });
  if (phone) await menu.click();
  const opener = page.getByRole('button', { name: 'Go to', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Go to' });
  const query = dialog.getByRole('textbox');
  await expect(query).toBeFocused();
  await query.fill('calendar');
  await query.press('ArrowDown');
  await expect(dialog.getByRole('link', { name: 'Journal calendar' })).toBeFocused();
  await page.keyboard.press('Escape');
  // Focus returns before the native close event unmounts the dialog and resets its open state.
  await expect(page.locator('dialog.go-to-dialog')).toHaveCount(0);
  await expect(phone ? menu : opener).toBeFocused();
  await page.keyboard.press('Control+k');
  await query.fill('no such collection');
  await expect(dialog.getByRole('status')).toHaveText('No matching page or collection.');
  await query.press('Enter');
  await expect(dialog).toBeVisible();
  await query.fill('DRINKS');
  await expect(dialog.getByRole('link', { name: list.name })).toBeVisible();
  await query.press('Enter');
  await expect(page).toHaveURL('/lists/' + list.id);
  await expect(dialog).toHaveCount(0);
  expect(archive.writes).toEqual([]);
});

test('Home switches layout and can reuse a search as a draft without saving', async ({ page, archive }) => {
  await page.route('**/api/overview', (route) =>
    route.fulfill({
      json: {
        lists: [list],
        recent: archive.items.map((item) => ({
          ...item,
          kind: 'collection',
          recordKind: 'item',
          listName: list.name,
          recordedAt: item.createdAt,
        })),
        ranked: [],
        favorites: [],
        notAgain: [],
        lastTimes: [],
      },
    }),
  );
  await page.goto('/');
  const layout = page.getByRole('group', { name: 'Recent layout' });
  await expect(layout.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
  const gallery = layout.getByRole('button', { name: 'Gallery view' });
  await gallery.click();
  const recent = page.getByRole('region', { name: 'Recently saved' });
  await expect(recent.getByRole('link')).toHaveCount(2);
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(page).toHaveURL('/patterns/calendar');
  await page.goBack();
  await expect(gallery).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('searchbox', { name: 'Find a name, place or note' }).fill('  Orange blossom cake  ');
  await page.getByRole('button', { name: 'Add this name' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add item' });
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Orange blossom cake');
  await expect(dialog.getByLabel('Save in')).toHaveValue('inbox');
  expect(archive.writes).toEqual([]);
});

test('Home keeps the newest pair ahead of the reminder on phones in both views', async ({
  page,
  archive,
}) => {
  const recent = ['Atlas', 'Perfect Days', 'Green tea', 'Notebook'].map((title, index) => ({
    ...archive.items[0],
    id: 'recent-' + index,
    title,
    kind: 'collection',
    recordKind: 'item',
    listName: list.name,
    recordedAt: Date.now() - index * 3600000,
  }));
  await page.route('**/api/overview', (route) =>
    route.fulfill({
      json: { lists: [list], recent, ranked: [], favorites: [], notAgain: [], lastTimes: [] },
    }),
  );
  await page.route('**/api/memories?*', (route) => {
    const records = route.request().url().includes('call=favorite')
      ? [
          {
            id: 'old',
            kind: 'saved',
            title: 'Old favorite',
            listId: list.id,
            listName: list.name,
            date: '2025-01-01',
            reaction: 'favorite',
            note: '',
          },
        ]
      : [];
    return route.fulfill({ json: { records, total: records.length, nextOffset: null } });
  });
  await page.goto('/');
  const reminder = page.getByRole('region', { name: 'Your reminders' });
  await expect(reminder).toBeVisible();
  const links = page.locator('[data-recent-record]');
  await expect(links).toHaveCount(4);
  for (const view of ['Gallery', 'List']) {
    await page.getByRole('button', { name: view + ' view' }).click();
    const second = (await links.nth(1).boundingBox())!;
    const third = (await links.nth(2).boundingBox())!;
    const card = (await reminder.boundingBox())!;
    if (page.viewportSize()!.width <= 680) {
      expect(second.y + second.height).toBeLessThan(card.y);
      expect(card.y + card.height).toBeLessThan(third.y);
      await links.nth(1).focus();
      await page.keyboard.press('Tab');
      await expect(reminder.getByRole('link')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(links.nth(2)).toBeFocused();
    } else {
      expect(third.x + third.width).toBeLessThan(card.x);
    }
  }
});
