import { mkdir, readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { setupLargeArchive } from './large-archive-fixture';
import { archiveFile } from '../src/shared/portability';

async function capture(page: Page, name: string, project: string) {
  if (!process.env.WORTH_LARGE_QA) return;
  await mkdir(process.env.WORTH_LARGE_QA, { recursive: true });
  await page.screenshot({ path: `${process.env.WORTH_LARGE_QA}/${name}-${project}.png` });
}

test('a populated archive keeps quick capture and older search results reachable after a failed page', async ({
  page,
  archive,
}, info) => {
  const { file } = await setupLargeArchive(page, archive);
  const phone = info.project.name === 'phone';
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  async function chooseScope(label: string, value: string) {
    if (phone) {
      await filters.click();
      const sheet = page.getByRole('dialog', { name: 'Search filters' });
      await sheet.getByRole('combobox', { name: 'Result type', exact: true }).selectOption(value);
      await sheet.getByRole('button', { name: 'Show results', exact: true }).click();
    } else {
      await page.getByRole('button', { name: label, exact: true }).press('Enter');
    }
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add item', exact: true });
  await add.getByLabel('Name', { exact: true }).fill('The little late-night bakery');
  await add.getByRole('button', { name: /^(Quick save|Save item|Save entry|Save)$/ }).click();
  await expect(page.getByRole('region', { name: 'Recently saved', exact: true })).toContainText(
    'The little late-night bakery',
  );
  await page.getByRole('searchbox').fill('Cafe');
  await page.getByRole('searchbox').press('Enter');
  await chooseScope('Items', 'items');
  const count = page.locator('.search-results').getByRole('status');
  await expect(count).toContainText('SHOWING 40 RESULTS');
  await capture(page, 'large-search', info.project.name);
  await page.getByRole('button', { name: 'Show more results', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('More results couldn’t load');
  await expect(page.getByRole('region', { name: 'Items', exact: true }).getByRole('link')).toHaveCount(40);
  await page.getByRole('button', { name: 'Retry more results', exact: true }).click();
  await expect(count).toContainText('SHOWING 80 RESULTS');
  await expect(
    page.getByRole('region', { name: 'Items', exact: true }).getByRole('link').nth(40),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Show more results', exact: true }).click();
  await expect(count).toHaveText('90 RESULTS');
  const original = page
    .getByRole('region', { name: 'Items', exact: true })
    .getByRole('link')
    .filter({ hasText: 'Cafe by the old cinema' });
  await original.click();
  await expect(page).toHaveURL(new RegExp(`focus=item:${file.items[0].id}`));
  const saved = page.getByRole('dialog', { name: 'Cafe by the old cinema', exact: true });
  await expect(saved.getByRole('textbox')).toHaveCount(0);
  await expect(saved.getByRole('heading', { name: 'Cafe by the old cinema', exact: true })).toBeVisible();
  await page.goBack();
  await expect(original).toBeFocused();
  await expect(original).toBeInViewport({ ratio: 1 });
  await expect(count).toHaveText('90 RESULTS');
  if (phone)
    await expect(page.getByRole('button', { name: 'Remove Items filter', exact: true })).toBeVisible();
  else
    await expect(page.getByRole('button', { name: 'Items', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  await page.getByRole('textbox', { name: 'Search your archive', exact: true }).fill('Bench');
  await chooseScope('Collections', 'lists');
  await expect(page.getByText('No matches with this filter.', { exact: true })).toBeVisible();
  await expect(
    phone ? filters : page.getByRole('button', { name: 'Collections', exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Search all categories', exact: true }).click();
  await expect(phone ? filters : page.getByRole('button', { name: 'All', exact: true })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a populated archive downloads usable JSON and Excel and requires restore preview', async ({
  page,
  archive,
}, info) => {
  const { file } = await setupLargeArchive(page, archive);
  await page.goto('/settings');
  let download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export records without photos', exact: true }).click();
  const json = await readFile((await (await download).path())!, 'utf8');
  expect(archiveFile.parse(JSON.parse(json))).toEqual(file);
  download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Excel (.xlsx)', exact: true }).click();
  const excel = unzipSync(new Uint8Array(await readFile((await (await download).path())!)));
  expect(strFromU8(excel['xl/worksheets/sheet1.xml'])).toContain('Cafe by the old cinema');
  expect(strFromU8(excel['xl/worksheets/sheet1.xml']).match(/<row\b/g)).toHaveLength(361);
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'my-archive.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await expect(page.locator('.restore-preview')).toContainText('360 items · 694 logs · 97 earlier workouts');
  expect(archive.writes.filter((write) => write.path === '/import')).toHaveLength(0);
  await capture(page, 'large-restore-preview', info.project.name);
  await page.getByRole('button', { name: 'Restore previewed data', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('25 lists');
  expect(archive.writes.filter((write) => write.path === '/import')).toHaveLength(1);
});
