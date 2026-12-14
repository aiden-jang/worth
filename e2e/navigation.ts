import { expect, type Page } from '@playwright/test';

export async function closeItemSheet(page: Page) {
  const close = page
    .locator('dialog.item-sheet[open], dialog[data-collection-reader][open]')
    .getByRole('button', { name: /^Close (item|details)$/ });
  if (await close.isVisible()) await close.click();
}

export async function editItem(page: Page, title: string) {
  await closeItemSheet(page);
  await page.getByLabel(`More options for ${title}`, { exact: true }).click();
  await page.getByRole('button', { name: `Edit ${title}`, exact: true }).click();
}

export async function openEditDetails(page: Page) {
  const editor = page.locator('dialog.item-editor-dialog[open]');
  await editor.waitFor();
  const details = editor.locator('.item-editor-more:not([open]) > summary');
  if (await details.isVisible()) await details.click();
}

export async function collectionOptions(page: Page) {
  await closeItemSheet(page);
  const summary = page.getByLabel('Collection options', { exact: true });
  if (!(await summary.evaluate((node) => (node.parentElement as HTMLDetailsElement).open)))
    await summary.click();
}

export async function entryOptions(page: Page) {
  await closeItemSheet(page);
  const summary = page.getByLabel('Entry options', { exact: true });
  if (!(await summary.evaluate((node) => (node.parentElement as HTMLDetailsElement).open)))
    await summary.click();
}

export async function activityTools(
  page: Page,
  section: 'Overview' | 'Routines' | 'Progress' | 'Search past activity',
) {
  const tab = page
    .getByRole('group', { name: 'Activity sections', exact: true })
    .getByRole('button', { name: section === 'Search past activity' ? 'Overview' : section, exact: true });
  if ((await tab.getAttribute('aria-pressed')) !== 'true') await tab.click();
  await expect(tab).toHaveAttribute('aria-pressed', 'true');
  if (section !== 'Search past activity') return;
  const summary = page.locator('.activity-secondary > summary').filter({ hasText: section });
  if (!(await summary.evaluate((node) => (node.parentElement as HTMLDetailsElement).open)))
    await summary.click();
}

export async function finishWorkout(page: Page) {
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Finish workout?', exact: true });
  await dialog.getByRole('button', { name: 'Finish workout', exact: true }).click();
}
