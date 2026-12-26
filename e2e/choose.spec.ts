import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { test, expect, item, list } from './fixtures';
import { inboxPayload } from '../src/shared/inbox';
import type { MemoryRecord } from '../src/shared/memories';

const book: MemoryRecord = {
  id: 'book',
  itemId: 'book',
  listId: list.id,
  listName: 'Books',
  title: 'The illustrated atlas',
  note: 'Light reading for a quiet afternoon.',
  date: '2026-11-01',
  kind: 'saved',
  location: '',
  order: '',
  reaction: 'favorite',
  hasPhoto: false,
};
const choices: MemoryRecord[] = [
  book,
  {
    ...book,
    id: 'place',
    itemId: null,
    listId: null,
    listName: 'Unfiled',
    title: 'The corner bookshop',
    note: 'For a rainy day.',
    kind: 'unfiled',
    reaction: null,
    wantToTry: true,
  },
  {
    ...book,
    id: 'moisturizer',
    itemId: 'moisturizer',
    listName: 'Skincare',
    title: 'Daily moisturizer',
    note: 'Too heavy for me.',
    reaction: 'would_not_again',
  },
];
const place = choices[1];

for (const withOpinion of [false, true]) {
  test(`Home opens Want to try and marks the original plan tried ${withOpinion ? 'with' : 'without'} an opinion`, async ({
    page,
    archive,
  }, info) => {
    const plum = {
      ...item,
      id: '55555555-5555-4555-8555-555555555555',
      title: 'Plum Lantern',
      type: 'Junmai ginjo',
      note: 'Try chilled.',
      wantToTry: true,
      tried: false,
      decision: null,
    };
    const snack = {
      ...inboxPayload.parse({
        title: 'Sea Salt Crisps',
        note: 'The ridged ones.',
        wantToTry: true,
        tried: false,
      }),
      id: '66666666-6666-4666-8666-666666666666',
      revision: 0,
      createdAt: 1,
      updatedAt: 1,
    };
    archive.list.name = 'Drinks';
    archive.items.push(plum);
    archive.inbox.push(snack);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(`**/api/items/${plum.id}`, (route) =>
      route.request().method() === 'GET' ? route.fulfill({ json: { item: plum } }) : route.fallback(),
    );
    await page.route('**/api/memories?**', (route) => {
      const query = new URL(route.request().url()).searchParams;
      const records: MemoryRecord[] = [
        {
          ...book,
          id: plum.id,
          itemId: plum.id,
          title: plum.title,
          listName: 'Drinks',
          note: plum.note,
          wantToTry: plum.wantToTry,
          reaction: plum.decision,
        },
        {
          ...place,
          id: snack.id,
          title: snack.title,
          note: snack.note,
          wantToTry: snack.wantToTry,
          reaction: snack.decision,
        },
      ];
      const filtered =
        query.get('mode') === 'saved'
          ? records.filter((record) => query.get('want') !== '1' || record.wantToTry)
          : [];
      return route.fulfill({ json: { records: filtered, total: filtered.length, nextOffset: null } });
    });
    async function capture(name: string) {
      if (!process.env.WORTH_CHOICES_QA) return;
      await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      await page.screenshot({ path: `${process.env.WORTH_CHOICES_QA}/${name}-${info.project.name}.png` });
    }

    await page.goto('/');
    const home = page.getByRole('link', { name: 'Want to try', exact: true });
    await expect(home).toBeVisible();
    if (!withOpinion) await capture('want-home');
    await home.click();
    await expect(page).toHaveURL(/\/choose\?view=want$/);
    await expect(page.getByRole('heading', { name: 'Want to try', exact: true })).toBeVisible();
    const plans = page.locator('.choice-plan-row');
    const row = plans.filter({ hasText: plum.title });
    const opener = row.getByRole('button', { name: `I tried it: ${plum.title}` });
    await expect(plans).toHaveCount(2);
    await expect(row).toContainText('Drinks');
    await expect(row).toContainText(plum.note);
    await expect(row.getByRole('link', { name: plum.title })).toHaveAttribute(
      'href',
      `/lists/${list.id}?focus=item:${plum.id}&view=1`,
    );
    if (!withOpinion) {
      await capture('want-list');
      const title = row.getByRole('link', { name: plum.title });
      await title.click();
      const details = page.getByRole('dialog', { name: plum.title, exact: true });
      await expect(details).toContainText(plum.note);
      await expect(details.getByRole('textbox')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(title).toBeFocused();
      await expect(plans).toHaveCount(2);
    }
    await opener.click();
    const review = page.getByRole('dialog', { name: 'How was it?', exact: true });
    await expect(review.getByText('Drinks · Junmai ginjo')).toBeVisible();
    await expect(review.getByText(plum.note, { exact: true })).toBeVisible();
    await expect(review.getByRole('button', { name: 'Mark as tried' })).toBeEnabled();
    await review.getByRole('button', { name: 'Add an entry' }).click();
    await review.getByRole('button', { name: 'Meh', exact: true }).click();
    await review.getByRole('textbox', { name: 'New note optional', exact: true }).fill('Served warm.');
    await expect(review.getByRole('checkbox', { name: 'Also use as my overall call' })).not.toBeChecked();
    await expect(review.getByRole('button', { name: 'Save entry' })).toBeInViewport();
    await capture('want-visit');
    await review.getByRole('button', { name: 'Just tried' }).click();
    await expect(review.getByRole('button', { name: 'Meh', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await page.keyboard.press('Escape');
    await expect(review).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(archive.writes).toEqual([]);
    await opener.click();
    if (withOpinion) await review.getByRole('button', { name: 'Not again', exact: true }).click();
    const save = review.getByRole('button', {
      name: 'Mark as tried',
    });
    await expect(save).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(withOpinion ? 'want-review-opinion' : 'want-review-no-opinion');
    expect(archive.writes).toEqual([]);
    await save.click();
    await expect(review).toHaveCount(0);
    await expect(row).toHaveCount(0);
    const receipt = page.locator('.choice-plan-receipt');
    await expect(receipt.getByRole('status')).toContainText(`${plum.title} marked as tried.`);
    await expect(receipt).toContainText(`${withOpinion ? 'Not again' : 'No opinion'} · Saved note kept`);
    const viewItem = receipt.getByRole('link', { name: `View item ${plum.title}` });
    await expect(viewItem).toBeFocused();
    await capture(withOpinion ? 'want-saved-opinion' : 'want-saved-no-opinion');
    expect(archive.writes).toEqual([
      {
        path: `/items/${plum.id}`,
        body: { tried: true, wantToTry: false, ...(withOpinion ? { decision: 'would_not_again' } : {}) },
      },
    ]);
    expect(plum).toMatchObject({
      note: 'Try chilled.',
      wantToTry: false,
      tried: true,
      decision: withOpinion ? 'would_not_again' : null,
    });
    expect(archive.logs).toHaveLength(0);
    await viewItem.click();
    const reader = page.getByRole('dialog', { name: plum.title, exact: true });
    await expect(reader.getByText('Try chilled.', { exact: true })).toBeVisible();
    if (withOpinion) await expect(reader.getByText('Not again.', { exact: true })).toBeVisible();
    await expect(page).toHaveURL('/choose?view=want');
    await page.goBack();
    await expect(viewItem).toBeFocused();
    await expect(row).toHaveCount(0);
    if (!withOpinion) {
      await page.getByRole('button', { name: `I tried it: ${snack.title}` }).click();
      await expect(review.getByText('The ridged ones.', { exact: true })).toBeVisible();
      await review.getByRole('button', { name: 'Mark as tried' }).click();
      await expect(receipt).toContainText(`${snack.title} marked as tried.`);
      const saved = receipt.getByRole('link', { name: `View item ${snack.title}` });
      await saved.click();
      await expect(page.getByRole('dialog', { name: snack.title, exact: true })).toContainText(snack.note);
      await page.keyboard.press('Escape');
      await expect(saved).toBeFocused();
      expect(snack).toMatchObject({ note: 'The ridged ones.', wantToTry: false, tried: true });
    }
  });
}

test('Discover brings back an old favorite and keeps the location when drawing picks', async ({
  page,
  archive,
}, info) => {
  const favorite = { ...book, date: '2024-01-15', location: 'Brooklyn' };
  archive.items.push({
    ...item,
    id: book.id,
    title: book.title,
    type: 'Book',
    note: book.note,
    decision: 'favorite',
  });
  const requests: URLSearchParams[] = [];
  await page.route('**/api/memories?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(params);
    const filtered = params.get('location') === 'Brooklyn';
    const records = filtered ? [favorite] : [place, favorite];
    return route.fulfill({
      json: {
        records,
        total: records.length,
        nextOffset: null,
        suggestion: params.get('suggest') === '1' ? favorite : undefined,
      },
    });
  });
  await page.goto('/choose');
  const suggestion = page.locator('.recall-suggestion');
  await expect(suggestion.getByRole('link')).toHaveAttribute(
    'href',
    `/lists/${list.id}?focus=item:book&view=1`,
  );
  const oldFavorite = suggestion.getByRole('link');
  await oldFavorite.click();
  await expect(page.getByRole('dialog', { name: book.title, exact: true })).toContainText(book.note);
  await expect(page).toHaveURL('/choose');
  await page.goBack();
  await expect(oldFavorite).toBeFocused();
  await suggestion.getByRole('button', { name: 'Browse old favorites' }).click();
  await expect(page).toHaveURL(/view=favorite&older=1/);
  await page.getByRole('button', { name: /Remove Favorites saved/ }).click();
  await expect(page).toHaveURL('/choose?view=favorite');
  await page.getByRole('button', { name: 'All saved', exact: true }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Discover filters' });
  await dialog.getByLabel('Location').fill('Brooklyn');
  await dialog.getByLabel('Rediscover').selectOption('favorite');
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/discover-location-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  await dialog.getByRole('button', { name: 'Show results' }).click();
  await expect(page.locator('.choice-list article')).toHaveCount(1);
  await expect(suggestion).toHaveCount(0);
  await page.getByRole('button', { name: 'Pick for me' }).click();
  await expect(page.getByText('Why this pick')).toBeVisible();
  expect(Object.fromEntries(requests.at(-1)!)).toMatchObject({
    location: 'Brooklyn',
    rediscover: 'favorites',
    pick: 'again',
  });
  await page.getByRole('button', { name: 'See all matches' }).click();
  await page.getByRole('button', { name: 'Remove Brooklyn filter' }).click();
  await expect(page).not.toHaveURL(/Brooklyn/);
  await expect(page).toHaveURL(/older=1/);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(suggestion).toBeVisible();
  expect(archive.writes).toEqual([]);
});

test('Home choices browse actual opinions and plans across categories with clearable search', async ({
  page,
  archive,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/memories?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get('q')?.toLowerCase() ?? '';
    const records = choices.filter(
      (record) =>
        (!params.get('call') || record.reaction === params.get('call')) &&
        (params.get('want') !== '1' || record.wantToTry) &&
        (!q || `${record.title} ${record.note}`.toLowerCase().includes(q)),
    );
    return route.fulfill({ json: { records, total: records.length, nextOffset: null } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Pick for me', exact: false }).click();
  await expect(page.getByRole('heading', { name: 'A few to consider.' })).toBeVisible();
  await page.getByRole('button', { name: 'See all matches' }).click();
  await expect(page.getByRole('heading', { name: 'Discover.' })).toBeVisible();
  await expect(page.locator('.choice-card')).toHaveCount(3);
  await expect(page.getByRole('img', { name: 'Not again', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Favorites', exact: true }).click();
  await expect(page.locator('.choice-card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: book.title })).toHaveAttribute(
    'href',
    `/lists/${list.id}?focus=item:book&view=1`,
  );
  await page.getByRole('button', { name: 'Want to try', exact: true }).click();
  await expect(page.locator('.choice-plan-row')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'The corner bookshop' })).toHaveAttribute(
    'href',
    '/inbox?focus=place&view=1',
  );
  await page.getByRole('button', { name: 'All saved', exact: true }).click();
  await expect(page.getByRole('button', { name: 'All saved', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.choice-card')).toHaveCount(3);
  const search = page.getByRole('searchbox', { name: 'Search your saved choices' });
  await search.fill('quiet');
  await expect(page.locator('.choice-card')).toHaveCount(1);
  await expect(page.getByText(book.note, { exact: true })).toBeVisible();
  archive.items.push({
    ...item,
    id: book.id,
    title: book.title,
    type: 'Book',
    note: book.note,
    decision: 'favorite',
  });
  const result = page.getByRole('link', { name: book.title, exact: true });
  await result.click();
  const details = page.getByRole('dialog', { name: book.title, exact: true });
  await expect(details).toContainText(book.note);
  await expect(page).toHaveURL('/choose?q=quiet');
  await details.getByRole('button', { name: 'Close details' }).click();
  await expect(result).toBeFocused();
  await expect(search).toHaveValue('quiet');
  await expect(page.locator('.choice-card')).toHaveCount(1);
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/discover-return-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  await page.getByRole('button', { name: 'Clear choice search' }).click();
  await expect(search).toBeFocused();
  await expect(page.locator('.choice-card')).toHaveCount(3);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/choose-${info.project.name}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/choose-viewport-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  await page.route('**/api/items/book/recent-visits', (route) =>
    route.fulfill({
      json: {
        total: 2,
        visits: [
          { id: 'latest', happenedOn: '2026-12-04', note: 'Better on paper.', reaction: 'meh' },
          { id: 'first', happenedOn: '2026-11-10', note: 'Loved the maps.', reaction: null },
        ],
      },
    }),
  );
  archive.inbox.push({
    ...inboxPayload.parse({ title: place.title, note: place.note, wantToTry: true }),
    id: place.id,
    revision: 0,
    createdAt: 1,
    updatedAt: 1,
  });
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const comparison = page.getByRole('region', { name: 'Side by side' });
  await page.getByRole('button', { name: 'Select The illustrated atlas for comparison' }).click();
  await search.fill('nothing matches this');
  await expect(page.getByRole('heading', { name: 'Nothing here yet.' })).toBeVisible();
  await expect(comparison.getByText(book.title)).toBeVisible();
  await search.clear();
  await search.pressSequentially('bookshop');
  await expect(search).toHaveValue('bookshop');
  await page.getByRole('button', { name: 'Select The corner bookshop for comparison' }).click();
  await expect(comparison.getByRole('heading')).toHaveText([book.title, place.title]);
  await expect(comparison.getByText('Better on paper.')).toBeVisible();
  await expect(comparison.getByText('No entries recorded.')).toBeVisible();
  await expect(comparison.locator('.mini button').first()).toHaveAccessibleName(/Nov 10, 2026 · No reaction/);
  await expect(comparison.locator('.mini button').last()).toHaveAccessibleName(/Dec 4, 2026 · Meh/);
  const title = comparison.getByRole('link', { name: place.title });
  await expect(comparison).toBeFocused();
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(title).toHaveCSS('color', 'rgb(18, 25, 21)');
  await expect(title).toHaveAttribute('href', '/inbox?focus=place&view=1');
  await title.click();
  const reader = page.getByRole('dialog', { name: place.title, exact: true });
  await expect(reader).toContainText(place.note);
  await page.goBack();
  await expect(reader).toHaveCount(0);
  await expect(title).toBeFocused();
  await expect(search).toHaveValue('bookshop');
  await expect(comparison.getByRole('heading')).toHaveText([book.title, place.title]);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(comparison).toBeFocused();
  const bookTitle = comparison.getByRole('link', { name: book.title });
  await expect(bookTitle).toBeInViewport({ ratio: 1 });
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Select Daily moisturizer for comparison' })).toBeDisabled();
  if (process.env.WORTH_CHOICES_QA)
    await page.screenshot({
      path: process.env.WORTH_CHOICES_QA + '/compare-' + info.project.name + '.png',
      animations: 'disabled',
    });
  await bookTitle.click();
  const comparedBook = page.getByRole('dialog', { name: book.title, exact: true });
  await expect(comparedBook).toContainText(book.note);
  await comparedBook.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(book.title);
  await page.goBack();
  await expect(comparedBook).toContainText(book.note);
  await expect(comparedBook.getByText('Changes saved')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(bookTitle).toBeFocused();
  await expect(comparison.getByRole('heading')).toHaveText([book.title, place.title]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  for (const width of [320, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.route('**/api/items/moisturizer/recent-visits', (route) =>
    route.fulfill({ json: { total: 0, visits: [] } }),
  );
  await comparison.getByRole('button', { name: 'Replace The illustrated atlas in comparison' }).click();
  await expect(search).toBeFocused();
  await page.getByRole('button', { name: 'Select Daily moisturizer for comparison' }).click();
  await expect(comparison.getByRole('heading')).toHaveText(['Daily moisturizer', place.title]);
  await expect(comparison).toBeFocused();
  await comparison.getByRole('button', { name: 'Clear comparison' }).click();
  await expect(search).toBeFocused();
  await expect(comparison.getByRole('heading')).toHaveCount(0);
  expect(archive.writes).toEqual([]);
});

test('comparison separates the saved format from details on each latest entry', async ({
  page,
  archive,
}, info) => {
  const records = [
    { ...book, version: 'Hardcover', note: '' },
    { ...place, wantToTry: false, reaction: 'favorite', type: 'Places' },
  ];
  archive.inbox.push({
    ...inboxPayload.parse({ title: place.title, note: place.note, decision: 'favorite' }),
    id: place.id,
    revision: 1,
    createdAt: 1,
    updatedAt: 2,
    visits: [
      {
        id: crypto.randomUUID(),
        createdAt: 2,
        happenedOn: '2026-12-02',
        note: '',
        photo: null,
        context: { order: 'Iced tea', version: '', location: 'Upstairs', reaction: 'favorite' },
      },
    ],
  });
  await page.route('**/api/memories?**', (route) =>
    route.fulfill({ json: { records, total: 2, nextOffset: null } }),
  );
  await page.route('**/api/items/book/recent-visits', (route) =>
    route.fulfill({
      json: {
        total: 2,
        visits: [
          {
            id: 'latest',
            happenedOn: '2026-12-04',
            note: '',
            detail: 'Audiobook · On the train',
            reaction: 'meh',
          },
          { id: 'first', happenedOn: '2026-11-10', note: 'Loved the maps.', reaction: 'favorite' },
        ],
      },
    }),
  );
  await page.goto('/choose');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  for (const record of records)
    await page.getByRole('button', { name: 'Select ' + record.title + ' for comparison' }).click();
  const pair = page.getByRole('region', { name: 'Side by side' });
  const cards = pair.getByRole('article');
  await expect(cards.first().locator('.saved-copy p')).toHaveText(['2 readings', 'Hardcover']);
  await expect(cards.first().locator('.last')).toContainText('Audiobook · On the train');
  await expect(cards.last().locator('.saved-copy')).toContainText(place.note);
  await expect(cards.last().locator('.last')).toContainText('Iced tea · Upstairs');
  await expect(pair.getByText('No note', { exact: true })).toHaveCount(0);
  await expect(pair.getByRole('link', { name: book.title })).toBeInViewport({ ratio: 1 });
  await expect(pair.getByRole('link', { name: place.title })).toBeInViewport({ ratio: 1 });
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/comparison-details-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  expect(archive.writes).toEqual([]);
});

test('compact Add saves an opinion and note directly without requiring organization or a visit', async ({
  page,
  archive,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/labels', (route) => route.fulfill({ json: { labels: ['Daily use'] } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add item', exact: true });
  await expect(dialog.getByRole('button', { name: 'More details', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(dialog.getByRole('group', { name: 'Overall call', exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Type', { exact: true })).toBeHidden();
  await dialog.getByLabel('Name', { exact: true }).fill('Daily moisturizer');
  await dialog.getByRole('button', { name: 'Meh', exact: true }).click();
  await dialog.getByText('Add note', { exact: true }).click();
  const note = dialog.getByRole('textbox', { name: 'Note optional' });
  await note.fill('A little too heavy for me.');
  await dialog.getByText('Hide ↑').click();
  await expect(note).toBeHidden();
  await dialog.getByText('Edit note', { exact: true }).click();
  await expect(note).toHaveValue('A little too heavy for me.');
  await note.focus();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/add-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  const plan = dialog.getByRole('checkbox', { name: 'Want to try', exact: true });
  await plan.check();
  for (const name of ['Favorite', 'Meh', 'Not again'])
    await expect(dialog.getByRole('button', { name, exact: true })).toBeDisabled();
  if (process.env.WORTH_CHOICES_QA)
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/add-plan-${info.project.name}.png`,
      animations: 'disabled',
    });
  await plan.uncheck();
  await expect(dialog.getByRole('button', { name: 'Meh', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByRole('button', { name: 'More details' }).click();
  await dialog.getByText('Add labels', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Daily use', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(archive.inbox.at(-1)).toMatchObject({
    title: 'Daily moisturizer',
    note: 'A little too heavy for me.',
    decision: 'meh',
    wantToTry: false,
    tried: true,
    context: { labels: ['Daily use'] },
    memory: null,
  });
  expect(archive.logs).toHaveLength(0);
  expect(archive.writes.some((write) => write.path === '/lists')).toBe(false);
});

test('experience search identifies unrated entries and links directly to the matching visit', async ({
  page,
  archive,
}, info) => {
  archive.list.name = 'Places';
  const id = crypto.randomUUID(),
    visitId = crypto.randomUUID();
  const entry = {
    listId: '',
    listName: 'Unfiled',
    kind: 'inbox',
    itemId: null,
    title: 'Riverside library',
    id,
    visitId,
    date: '2025-02-08',
    detail: 'New reading room',
    visitReaction: true,
  };
  await page.route('**/api/search?**', (route) =>
    route.fulfill({
      json: {
        results: [
          entry,
          {
            ...entry,
            kind: 'log',
            listId: list.id,
            listName: archive.list.name,
            id: crypto.randomUUID(),
            visitId: undefined,
            title: 'A morning walk',
            detail: '2025-02-08 · On the river path',
          },
          {
            ...entry,
            id: crypto.randomUUID(),
            visitId: undefined,
            title: 'Corner cafe',
            decision: 'meh',
            detail: 'Too crowded',
          },
        ],
        nextOffset: null,
      },
    }),
  );
  await page.goto('/search?basis=visit');
  const row = page.getByRole('link', { name: /Riverside library/ });
  await expect(row.getByText('Experience', { exact: true })).toBeVisible();
  await expect(row).toHaveAttribute('href', '/inbox?focus=' + id + '&view=1&visit=' + visitId);
  await expect(
    page.getByRole('link', { name: /A morning walk/ }).getByText('Experience', { exact: true }),
  ).toBeVisible();
  const rated = page.getByRole('link', { name: /Corner cafe/ });
  await expect(rated.getByText('This experience', { exact: true })).toBeVisible();
  await expect(rated.getByText('Experience', { exact: true })).toHaveCount(0);
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/dated-search-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
});

test('Search shows labeled dislike results and finds plans without a search word', async ({
  page,
  archive,
}, info) => {
  archive.list.name = 'Drinks';
  const phone = info.project.name === 'phone';
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  const sheet = page.getByRole('dialog', { name: 'Search filters' });
  const drinks = page.getByRole('button', { name: 'Remove Drinks filter', exact: true });
  const dislike = page.getByRole('button', { name: 'Remove Not again filter', exact: true });
  await page.route('**/api/search?**', (route) => {
    const { searchParams } = new URL(route.request().url());
    const planned = searchParams.get('status') === 'want';
    return route.fulfill({
      json: {
        results: [
          {
            id: planned ? 'plan' : 'avoid',
            listId: list.id,
            listName: 'Drinks',
            kind: 'item',
            itemId: null,
            title: planned ? 'Try this next' : 'Plum Lantern',
            detail: planned ? 'Junmai ginjo' : 'Too sweet for me.',
            ...(planned
              ? { wantToTry: true }
              : {
                  decision: 'would_not_again',
                  matches: { detail: 'Junmai ginjo', note: 'Too sweet for me.' },
                }),
          },
        ],
        nextOffset: null,
      },
    });
  });
  await page.goto('/search?status=want');
  await expect(page.getByRole('link', { name: /Try this next/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Want to try filter' })).toBeVisible();
  await filters.click();
  await expect(sheet.getByRole('combobox', { name: 'Tried status', exact: true })).toHaveValue('want');
  await sheet.getByRole('button', { name: 'Clear all', exact: true }).click();
  await sheet.getByRole('combobox', { name: 'Collection', exact: true }).selectOption(list.id);
  await sheet.getByRole('combobox', { name: 'Your call', exact: true }).selectOption('would_not_again');
  await expect(page).toHaveURL(/\?status=want$/);
  await sheet.getByRole('button', { name: 'Show results', exact: true }).click();
  await expect(filters).toBeFocused();
  await expect(drinks).toBeVisible();
  await expect(dislike).toBeVisible();
  await page.getByLabel('Search your archive').fill('ginjo too sweet');
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get('q') === 'ginjo too sweet' &&
      url.searchParams.get('call') === 'would_not_again' &&
      !url.searchParams.has('status') &&
      url.searchParams.get('list') === list.id,
  );
  const result = page.getByRole('link', { name: /Plum Lantern/ });
  await expect(result.getByRole('img', { name: 'Not again' })).toBeVisible();
  await expect(result.getByText('Too sweet for me.')).toBeVisible();
  await expect(result.getByText('Drinks', { exact: true })).toBeVisible();
  await expect(result).toContainText('Junmai ginjo');
  await expect(result.locator('mark')).toHaveText(['ginjo', 'Too', 'sweet']);
  if (phone) {
    await expect(result).toBeInViewport({ ratio: 1 });
    await result.focus();
    await result.blur();
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/search-opinions-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  await page.reload();
  await expect(drinks).toBeVisible();
  await expect(dislike).toBeVisible();
  await expect(result).toBeVisible();
  await filters.click();
  await expect(sheet.getByRole('combobox', { name: 'Collection', exact: true })).toHaveValue(list.id);
  await expect(sheet.getByRole('combobox', { name: 'Your call', exact: true })).toHaveValue(
    'would_not_again',
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  if (process.env.WORTH_CHOICES_QA)
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/search-filters-${info.project.name}.png`,
      animations: 'disabled',
    });
  await sheet.getByRole('combobox', { name: 'Tried status', exact: true }).selectOption('tried');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(filters).toBeFocused();
  await expect(page.getByRole('button', { name: 'Remove Tried filter' })).toHaveCount(0);
  await dislike.click();
  await expect(page).toHaveURL(
    (url) => !url.searchParams.has('call') && url.searchParams.get('list') === list.id,
  );
  await expect(drinks).toBeFocused();
  await drinks.click();
  await expect(filters).toBeFocused();
  await expect(page).toHaveURL(/\?q=ginjo\+too\+sweet$/);
});

test('Pick for me explains picks, preserves their order on return, and redraws within filters', async ({
  page,
  archive,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  archive.list.name = 'Books';
  archive.items.push({ ...item, id: book.id, title: book.title, type: 'Book', note: book.note, logCount: 1 });
  archive.logs.push({
    id: 'atlas-visit',
    listId: list.id,
    itemId: book.id,
    title: 'Atlas at the library',
    happenedOn: '2026-10-12',
    note: 'Read in the library.',
    amount: null,
    unit: '',
    sets: null,
    reps: null,
    hasPhoto: false,
    createdAt: 1,
    updatedAt: 1,
  });
  archive.inbox.push({
    ...inboxPayload.parse({ title: place.title, note: place.note, wantToTry: true }),
    id: place.id,
    revision: 0,
    createdAt: 1,
    updatedAt: 1,
  });
  const pool: MemoryRecord[] = [
    book,
    place,
    ...['A quiet film', 'A walking trail', 'A light tea', 'A weekend exhibit'].map((title, index) => ({
      ...book,
      id: `pick-${index}`,
      itemId: `pick-${index}`,
      title,
      note: 'A quiet afternoon.',
    })),
    choices[2],
  ];
  const draws: URLSearchParams[] = [];
  await page.route('**/api/memories?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get('q')?.toLowerCase() ?? '';
    let records = pool.filter(
      (record) =>
        (!params.get('list') ||
          (params.get('list') === 'inbox'
            ? record.kind === 'unfiled'
            : record.listId === params.get('list'))) &&
        (!params.get('call') || record.reaction === params.get('call')) &&
        (params.get('want') !== '1' || record.wantToTry) &&
        (!q || `${record.title} ${record.note}`.toLowerCase().includes(q)),
    );
    if (params.get('pick')) {
      draws.push(params);
      records = records.filter(
        (record) =>
          (record.reaction === null || record.reaction === 'favorite') &&
          (record.reaction === 'favorite' || record.wantToTry),
      );
      const total = records.length;
      const excluded = (params.get('exclude') ?? '').split(',');
      records = [
        ...records.filter((record) => !excluded.includes(record.id)),
        ...records.filter((record) => excluded.includes(record.id)),
      ].slice(0, 3);
      return route.fulfill({ json: { records, total, nextOffset: null } });
    }
    return route.fulfill({ json: { records, total: records.length, nextOffset: null } });
  });
  await page.goto('/choose');
  await expect(page.locator('.choice-card')).toHaveCount(7);
  expect(draws).toHaveLength(0);
  await page.getByRole('button', { name: 'Pick for me', exact: true }).click();
  const picked = page.getByRole('region', { name: 'Your picks', exact: true });
  await expect(picked.getByRole('status')).toHaveText('3 picks from 6 matching choices');
  await expect(picked).toBeFocused();
  const reasonBlocks = picked.locator('.choice-pick-reason');
  const planned = picked.getByRole('article').filter({ has: page.getByRole('link', { name: place.title }) });
  await expect(planned.locator('.choice-pick-reason')).toContainText('On your Want to try list.');
  await expect(reasonBlocks.filter({ hasText: 'You marked this Favorite.' })).toHaveCount(2);
  await expect(picked.getByRole('img', { name: 'Not again', exact: true })).toHaveCount(0);
  const bookPick = picked.getByRole('link', { name: book.title, exact: true });
  const placePick = picked.getByRole('link', { name: place.title, exact: true });
  const pickTitles = picked.getByRole('link');
  const firstDraw = [book.title, place.title, 'A quiet film'];
  await expect(pickTitles).toHaveText(firstDraw);
  await expect(bookPick).toHaveAttribute('href', `/lists/${list.id}?focus=item:book&view=1`);
  await expect(placePick).toHaveAttribute('href', '/inbox?focus=place&view=1');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  if (process.env.WORTH_CHOICES_QA) {
    await mkdir(process.env.WORTH_CHOICES_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/picks-${info.project.name}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/picks-viewport-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  const placeReader = page.getByRole('dialog', { name: place.title, exact: true });
  await placePick.scrollIntoViewIfNeeded();
  await placePick.focus();
  const pickScroll = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Enter');
  await expect(placeReader).toContainText(place.note);
  await expect(page).toHaveURL('/choose');
  await page.goBack();
  await expect(placeReader).toHaveCount(0);
  await expect(pickTitles).toHaveText(firstDraw);
  await expect(placePick).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(pickScroll);
  expect(draws).toHaveLength(1);

  await page.goForward();
  await expect(placeReader).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pickTitles).toHaveText(firstDraw);
  await expect(placePick).toBeFocused();

  await bookPick.click();
  const bookReader = page.getByRole('dialog', { name: book.title, exact: true });
  await expect(bookReader).toContainText(book.note);
  if (process.env.WORTH_CHOICES_QA) {
    await page.screenshot({
      path: `${process.env.WORTH_CHOICES_QA}/pick-reader-${info.project.name}.png`,
      animations: 'disabled',
    });
  }
  await bookReader.getByRole('button', { name: /Read in the library/ }).click();
  const experience = page.getByRole('dialog', { name: 'Atlas at the library', exact: true });
  await expect(experience).toContainText('Read in the library.');
  await experience.getByRole('button', { name: 'Close details', exact: true }).click();
  await expect(experience).toHaveCount(0);
  await expect(pickTitles).toHaveText(firstDraw);
  await expect(bookPick).toBeFocused();
  expect(draws).toHaveLength(1);

  const secondDraw = ['A walking trail', 'A light tea', 'A weekend exhibit'];
  await page.getByRole('button', { name: 'Show other picks', exact: true }).click();
  await expect(pickTitles).toHaveText(secondDraw);
  expect(draws[1].get('exclude')).toBe('book,place,pick-0');
  await page.goForward();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(pickTitles).toHaveText(secondDraw);
  const search = page.getByRole('searchbox', { name: 'Search your saved choices' });
  await search.fill('rainy');
  await expect(page).toHaveURL(/q=rainy/);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Collection', exact: true }).selectOption('inbox');
  await page.getByRole('button', { name: 'Show results' }).click();
  await expect(page).toHaveURL(/list=inbox/);
  await page.getByRole('button', { name: 'Want to try', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Want to try', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.choice-plan-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Pick for me', exact: true }).click();
  await expect(picked.getByRole('status')).toHaveText('1 pick from 1 matching choice');
  await expect(picked.getByText('Matches “rainy” in your saved details.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show other picks', exact: true })).toBeDisabled();
  expect(draws.at(-1)?.get('pick')).toBe('try');
  expect(draws.at(-1)?.get('list')).toBe('inbox');
  const filteredURL = page.url();
  await placePick.click();
  await expect(placeReader).toBeVisible();
  await expect(page).toHaveURL(filteredURL);
  await page.goBack();
  await expect(placeReader).toHaveCount(0);
  await expect(page).toHaveURL(filteredURL);
  await expect(pickTitles).toHaveText([place.title]);
  expect(draws).toHaveLength(3);
  await page.getByRole('button', { name: 'See all matches', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pick for me', exact: true })).toBeFocused();
  await expect(search).toHaveValue('rainy');
  await page.getByRole('button', { name: 'Filters · 1' }).click();
  await expect(page.getByRole('combobox', { name: 'Collection', exact: true })).toHaveValue('inbox');
  await page.getByRole('button', { name: 'Close filters' }).click();
  for (const width of [320, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(archive.writes).toEqual([]);
});

test('pick failures retry without broadening and a late draw cannot replace a different view', async ({
  page,
  archive,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let fail = true;
  let release: (() => void) | undefined;
  let delay = false;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/memories?**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('pick')) {
      if (fail) {
        fail = false;
        return route.fulfill({ status: 503, json: { error: 'UNAVAILABLE', message: 'Try again.' } });
      }
      if (delay) await pending;
      return route.fulfill({
        json: {
          records: params.get('pick') === 'try' ? [] : [book],
          total: params.get('pick') === 'try' ? 0 : 6,
          nextOffset: null,
        },
      });
    }
    return route.fulfill({ json: { records: [book, place], total: 2, nextOffset: null } });
  });
  await page.goto('/choose?view=favorite');
  await page.getByRole('button', { name: 'Pick for me', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Your picks couldn’t load.');
  await page.getByRole('button', { name: 'Retry picks', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Your picks', exact: true }).getByRole('status')).toHaveText(
    '1 pick from 6 matching choices',
  );
  delay = true;
  await page.getByRole('button', { name: 'Show other picks', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Finding a few choices…');
  await page.getByRole('button', { name: 'Want to try', exact: true }).click();
  release?.();
  await expect(page.getByRole('button', { name: 'Want to try', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('region', { name: 'Your picks', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pick for me', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No picks here yet.', exact: true })).toBeVisible();
  await expect(page.locator('.choice-card')).toHaveCount(0);
  await expect(
    page.getByText('Save something to Want to try. It can be a future pick.', { exact: true }),
  ).toBeVisible();
  expect(archive.writes).toEqual([]);
});
