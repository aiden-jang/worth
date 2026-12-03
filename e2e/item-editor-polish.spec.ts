import { mkdir } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, item, list, test } from './fixtures';
import { emptyItemContext } from '../src/shared/item-context';
import { editItem, openEditDetails } from './navigation';

test('a revisit draft survives browser history and clears after an explicit discard', async ({
  page,
  archive,
}) => {
  const title = archive.items[0].title;
  await page.goto('/lists');
  await page
    .getByRole('link', { name: new RegExp(archive.list.name) })
    .first()
    .click();
  const editor = page.getByRole('dialog', { name: title, exact: true });
  await editItem(page, title);
  await openEditDetails(page);
  const note = editor.getByRole('textbox', { name: 'Note', exact: true });
  const date = editor.getByLabel('Date', { exact: true });
  await date.fill('2026-09-03');
  await note.fill('The same table this time.');
  await expect(editor.getByText('Draft saved on this device.', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(editor).toHaveCount(0);
  await page.goForward();
  await editItem(page, title);
  await openEditDetails(page);
  await expect(date).toHaveValue('2026-09-03');
  await expect(note).toHaveValue('The same table this time.');
  await editor.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await editItem(page, title);
  await openEditDetails(page);
  await expect(note).toHaveValue('');
  await expect(date).not.toHaveValue('2026-09-03');
});

test('item editing separates calls from ranking and keeps saving visible', async ({
  page,
  archive,
}, info) => {
  archive.list.name = 'Drinks';
  archive.list.rankedIds = [];
  archive.items[0] = {
    ...archive.items[0],
    title: 'Light Citrus Wheat',
    type: '',
    decision: 'would_not_again',
    context: { ...structuredClone(emptyItemContext), fields: [{ name: 'Brand', value: 'Blue Moon' }] },
  };
  await page.goto('/lists/' + list.id);
  await editItem(page, 'Light Citrus Wheat');
  await openEditDetails(page);
  const editor = page.getByRole('dialog', { name: 'Light Citrus Wheat', exact: true });
  const call = editor.getByRole('region', { name: 'Your call for Light Citrus Wheat' });
  const save = editor.getByRole('button', { name: 'Save changes', exact: true });
  await expect(call.locator('.opinion-slip-title')).toHaveCount(0);
  await expect(call.getByText('UNRANKED', { exact: true })).toHaveCount(0);
  await expect(call.getByRole('button', { name: 'Not again', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(editor.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  for (const width of info.project.name === 'desktop' ? [1440, 768, 430, 390, 320] : [390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 780 });
    if (width <= 680) await expect(editor.locator('.item-editor-more')).toBeVisible();
    await openEditDetails(page);
    await editor.evaluate((node) => {
      node.scrollTop = 0;
    });
    await expect(save).toBeInViewport();
    await expect(page.locator('dialog.item-sheet[open], dialog.record-reader[open]')).toHaveCount(0);
    const card = await call.boundingBox();
    expect(card!.height).toBeLessThanOrEqual(180);
    expect(await editor.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    if (process.env.WORTH_EDITOR_QA) {
      await mkdir(process.env.WORTH_EDITOR_QA, { recursive: true });
      await page.screenshot({
        path: `${process.env.WORTH_EDITOR_QA}/editor-${info.project.name}-${width}.png`,
        animations: 'disabled',
      });
    }
  }
  await call.getByRole('button', { name: 'Not again', exact: true }).click();
  await expect(call.getByText('No call selected.', { exact: true })).toBeVisible();
  await call.getByRole('button', { name: 'Favorite', exact: true }).click();
  await expect(call.getByRole('button', { name: 'Favorite', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await call.getByRole('button', { name: 'Meh', exact: true }).click();
  const otherDetails = editor.getByText('Other product details', { exact: true });
  if (await otherDetails.isVisible()) await otherDetails.click();
  await editor.getByLabel('Price paid', { exact: true }).fill('0');
  await editor.getByLabel('Currency', { exact: true }).fill('USD');
  await expect(editor.getByText('Unsaved changes.', { exact: true })).toBeVisible();
  expect(archive.items[0].decision).toBe('would_not_again');
  await expect(save).toBeInViewport();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await save.click();
  await expect(editor.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  expect(archive.items[0]).toMatchObject({
    decision: 'meh',
    context: { fields: [{ name: 'Brand', value: 'Blue Moon' }], purchase: { price: 0, currency: 'USD' } },
  });
  expect(archive.list.rankedIds).toEqual([]);
  const name = editor.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('Light Citrus Wheat revisit');
  await name.press('Enter');
  await expect(
    page
      .getByRole('dialog', { name: 'Light Citrus Wheat revisit', exact: true })
      .getByText('Saved.', { exact: true }),
  ).toBeVisible();
  expect(archive.items[0].title).toBe('Light Citrus Wheat revisit');
});

test('mobile item editing keeps the draft on failure and reopens the saved item after success', async ({
  page,
  archive,
}, info) => {
  test.skip((page.viewportSize()?.width ?? Infinity) > 680, 'Phone editor flow.');
  const plum = {
    ...item,
    id: 'plum',
    title: 'Plum Lantern',
    type: 'Junmai ginjo',
    note: 'Too sweet for me.',
    decision: 'would_not_again' as const,
    logCount: 1,
    context: {
      ...emptyItemContext,
      fields: [
        { name: 'Brand', value: 'Lantern Brewery' },
        { name: 'Serving style', value: 'Chilled' },
      ],
    },
  };
  archive.items = [
    plum,
    ...Array.from({ length: 18 }, (_, i) => ({
      ...plum,
      id: `drink-${i}`,
      title: `${i < 9 ? 'Kumo' : 'Snow Peak'} ${i + 1}`,
      note: '',
      logCount: 0,
      context: undefined,
    })),
    { ...item, id: 'cedar', title: 'Cedar Junmai', type: 'Junmai', decision: 'would_not_again' },
  ];
  archive.logs = [
    {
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
    },
  ];
  Object.assign(archive.list, { name: 'Drinks', rankedIds: [], itemCount: archive.items.length });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/lists/${list.id}`);
  await page.getByRole('button', { name: /^Filters/ }).click();
  const filters = page.getByRole('dialog', { name: 'Collection filters', exact: true });
  await filters.getByRole('combobox', { name: 'Type', exact: true }).selectOption(plum.type);
  await filters.getByRole('button', { name: 'Show results', exact: true }).click();
  const notAgain = page
    .getByRole('group', { name: 'Filter by personal call' })
    .getByRole('button', { name: /^Not again/ });
  await notAgain.click();
  const row = page.locator('[data-item-id="plum"] > button');
  await row.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(0);
  await row.tap();
  const reader = page.locator('dialog.record-reader');
  await reader.getByRole('button', { name: 'Edit', exact: true }).tap();
  const editor = page.locator('dialog.item-editor-dialog');
  const name = editor.getByRole('textbox', { name: 'Name', exact: true });
  const type = editor.getByLabel('Type', { exact: true });
  const note = editor.getByRole('textbox', { name: /^Private note/ });
  const details = editor.locator('.item-editor-more');
  const summary = details.locator(':scope > summary');
  const brand = details.getByLabel('Brand or maker', { exact: true });
  const save = editor.getByRole('button', { name: 'Save changes', exact: true });
  await expect(name).toHaveValue(plum.title);
  await expect(type).toHaveValue(plum.type);
  await expect(note).toHaveValue(plum.note);
  for (const control of [name, type, note, summary, save]) await expect(control).toBeInViewport({ ratio: 1 });
  await expect(summary).toContainText('Lantern Brewery · 1 custom detail');
  await expect(brand).toBeHidden();
  await expect(save).toBeDisabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  async function capture(state: string) {
    if (!process.env.WORTH_EDITOR_QA) return;
    await mkdir(process.env.WORTH_EDITOR_QA, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: `${process.env.WORTH_EDITOR_QA}/plum-${state}-${info.project.name}.png` });
  }
  await capture('edit');
  await summary.tap();
  await expect(brand).toHaveValue('Lantern Brewery');
  await expect(details.getByLabel('Detail value 2', { exact: true })).toHaveValue('Chilled');
  await expect(save).toBeInViewport({ ratio: 1 });
  await capture('details');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await summary.tap();
  const updated = 'Too sweet for me, even chilled.';
  await note.fill(updated);
  await page.route(
    '**/api/items/plum',
    (route) => route.fulfill({ status: 503, json: { message: 'Couldn’t save your changes. Try again.' } }),
    { times: 1 },
  );
  await save.tap();
  await expect(editor.getByRole('alert')).toHaveText('Couldn’t save your changes. Try again.');
  await expect(note).toHaveValue(updated);
  expect(archive.items[0].note).toBe(plum.note);
  await save.tap();
  await expect(editor).toHaveCount(0);
  await expect(reader.getByRole('status')).toHaveText('Changes saved');
  await expect(reader.getByText(updated, { exact: true })).toBeVisible();
  await expect(reader.getByText('Not again.', { exact: true })).toBeVisible();
  await expect(reader.getByRole('button', { name: /Tried it chilled/ })).toBeVisible();
  expect(archive.writes.filter((write) => write.path === '/items/plum')).toHaveLength(1);
  await capture('saved');
  await reader.getByRole('button', { name: 'Close details' }).tap();
  await expect(row).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll);
  await expect(page.getByRole('button', { name: 'Remove Junmai ginjo filter' })).toBeVisible();
  await expect(notAgain).toHaveAttribute('aria-pressed', 'true');
});
