import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { useReaderEdit } from '../src/hooks/useReaderEdit';
import { refreshDiscover } from '../src/refreshDiscover';
import { inboxPayload } from '../src/shared/inbox';
import type { MemoryPage, MemoryRecord } from '../src/shared/memories';

afterEach(cleanup);

function ReaderRoute() {
  const edit = useReaderEdit();
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output>
        {location.pathname}
        {edit.saved && ' saved'}
      </output>
      <button onClick={() => edit.open('/edit')}>Edit</button>
      <button onClick={edit.cancel}>Cancel</button>
      <button onClick={edit.confirm}>Save</button>
      <button onClick={() => void navigate(-1)}>Back</button>
      <button onClick={() => void navigate(1)}>Forward</button>
    </>
  );
}

function openPage(path: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/search', path]}>
        <ReaderRoute />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a receipt belongs to the originating history entry for a single return', async () => {
  openPage('/reader');
  fireEvent.click(screen.getByText('Edit'));
  await screen.findByText('/edit');
  fireEvent.click(screen.getByText('Save'));
  await screen.findByText('/reader saved');
  fireEvent.click(screen.getByText('Back'));
  await screen.findByText('/search');
  fireEvent.click(screen.getByText('Forward'));
  await screen.findByText('/reader');
  fireEvent.click(screen.getByText('Edit'));
  await screen.findByText('/edit');
  fireEvent.click(screen.getByText('Cancel'));
  await screen.findByText('/reader');
});

test('a direct editor URL cannot bounce to an unrelated history entry', () => {
  openPage('/edit');
  fireEvent.click(screen.getByText('Save'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(screen.getByText('/edit')).toBeTruthy();
});

test('a changed pick keeps its position and is removed only from draws it no longer qualifies for', () => {
  const client = new QueryClient();
  const record: MemoryRecord = {
    id: 'one',
    kind: 'unfiled',
    itemId: null,
    listId: null,
    listName: 'Unfiled',
    title: 'Bookshop',
    type: '',
    note: '',
    location: '',
    order: '',
    date: '2025-01-02',
    reaction: 'favorite',
    hasPhoto: false,
  };
  const other = { ...record, id: 'two', title: 'Coffee' };
  const snapshot = ['discover-return', 'origin'];
  const picks = ['patterns', 'choice-picks', 'all', 'filters', 'draw'];
  const favorites = ['patterns', 'choice-picks', 'favorite', 'filters', 'draw'];
  const page = { records: [other, record], total: 6, nextOffset: null };
  client.setQueryData(picks, page);
  client.setQueryData(favorites, page);
  client.setQueryData(snapshot, { selection: [record, other], replaceFirst: false });
  const edited = {
    ...inboxPayload.parse({ title: 'Corner books', note: 'Look upstairs', wantToTry: true }),
    id: 'one',
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
  };
  refreshDiscover(client, edited);
  expect(client.getQueryData<MemoryPage>(picks)?.records.map((r) => r.title)).toEqual([
    'Coffee',
    'Corner books',
  ]);
  expect(client.getQueryData(favorites)).toEqual({ ...page, records: [other], total: 5 });
  refreshDiscover(client, { ...edited, wantToTry: false, decision: 'meh' });
  expect(client.getQueryData(picks)).toEqual({ ...page, records: [other], total: 5 });
  expect(client.getQueryData(snapshot)).toMatchObject({
    selection: [{ title: 'Corner books', note: 'Look upstairs', reaction: 'meh' }, other],
    replaceFirst: false,
  });
  client.clear();
});
