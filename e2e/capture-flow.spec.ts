import { expect, list, test } from './fixtures';

test('changing destinations keeps the draft and the note can be saved from the keyboard', async ({
  page,
  archive,
}) => {
  archive.list.name = 'Drinks';
  archive.extraLists = [
    { ...list, id: 'archived', name: 'Archived places', archived: true },
    { ...list, id: 'places', name: 'Places' },
  ];
  await page.goto('/lists/' + list.id);
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add item' });
  const name = add.getByLabel('Name', { exact: true });
  await name.fill('Hearth');
  await add.getByRole('button', { name: 'Change destination' }).click();
  const shortcuts = add.getByRole('group', { name: 'Other destinations' });
  await expect(shortcuts.getByRole('button', { name: 'Archived places' })).toHaveCount(0);
  await expect(shortcuts.getByRole('button', { name: 'Places' })).toBeVisible();
  await shortcuts.getByRole('button', { name: 'Unfiled' }).press('Enter');
  await expect(shortcuts).toBeHidden();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Hearth');
  await add.getByText('Add note', { exact: true }).click();
  const note = add.getByRole('textbox', { name: 'Note optional' });
  await expect(note).toBeFocused();
  await note.fill('Sit by the window.');
  await note.press('Control+Enter');
  await expect(add).toBeHidden();
  expect(archive.inbox).toMatchObject([{ title: 'Hearth', note: 'Sit by the window.', decision: null }]);
});

test('a long history can start at the first experience without changing any entries', async ({
  page,
  archive,
}) => {
  const item = archive.items[0];
  item.logCount = 51;
  archive.logs = Array.from({ length: 51 }, (_, index) => ({
    id: 'visit-' + index,
    listId: list.id,
    itemId: item.id,
    title: '',
    happenedOn: index === 0 ? '2024-11-01' : '2026-11-01',
    context: { order: 'With honey', location: 'Riverside', version: '', reaction: null },
    note: index === 0 ? '' : 'Visit ' + index,
    amount: null,
    unit: '',
    sets: null,
    reps: null,
    hasPhoto: false,
    createdAt: index,
    updatedAt: index,
  }));
  await page.goto('/lists/' + list.id + '?focus=item:' + item.id + '&view=1');
  const reader = page.locator('dialog.record-reader');
  const moments = reader.locator('.record-reader-history-link');
  const order = reader.getByRole('combobox', { name: 'Experience order' });
  await expect(moments).toHaveCount(50);
  await expect(moments.first()).toContainText('Visit 50');
  await order.selectOption('oldest');
  await expect(moments.first()).toContainText('With honey · Riverside');
  await order.selectOption('newest');
  await expect(moments.first()).toContainText('Visit 50');
  expect(archive.writes).toHaveLength(0);
});
