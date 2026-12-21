import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { ChoosePage } from '../src/pages/ChoosePage';
import type { MemoryRecord } from '../src/shared/memories';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function openDiscover(pickOnOpen = false) {
  const records: MemoryRecord[] = ['Atlas', 'Bookshop', 'Tea'].map((title, index) => ({
    id: String(index),
    title,
    listId: null,
    listName: 'Unfiled',
    itemId: null,
    kind: 'unfiled',
    date: '2025-01-01',
    location: 'Soho',
    note: title + ' note',
    order: '',
    reaction: index === 0 ? 'favorite' : null,
    wantToTry: index === 1,
    hasPhoto: false,
  }));
  const memories = vi.spyOn(api, 'memories').mockResolvedValue({ records, total: 3, nextOffset: null });
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [] });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })}
    >
      <MemoryRouter initialEntries={[{ pathname: '/choose', state: { pickOnOpen } }]}>
        <ChoosePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return memories;
}
test('Home starts a draw and Discover can go back to all choices', async () => {
  const memories = openDiscover(true);
  fireEvent.click(await screen.findByRole('button', { name: 'See all matches' }));
  expect(memories.mock.calls[0][0].pick).toBe('all');
  expect(await screen.findByRole('heading', { name: 'Discover.' })).toBeVisible();
});
test('compare two saved records, remove a selection and switch to older plans and favorites', async () => {
  const memories = openDiscover();
  await screen.findByText('Atlas');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Compare two');
  click('Compare Atlas');
  click('Compare Bookshop');
  const comparison = within(screen.getByRole('region', { name: 'Side by side' }));
  expect(comparison.getByText('Atlas note')).toBeVisible();
  expect(comparison.getByText('Want to try')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Compare Tea' })).toBeDisabled();
  click('Remove Atlas from comparison');
  click('Compare Tea');
  expect(comparison.getByText('Tea note')).toBeVisible();
  click('Old favorites');
  await waitFor(() =>
    expect(memories.mock.calls.at(-1)?.[0]).toMatchObject({ rediscover: 'favorites', call: 'favorite' }),
  );
  expect(await screen.findByText('Select two choices to compare.')).toBeVisible();
  click('Still on my list');
  await waitFor(() =>
    expect(memories.mock.calls.at(-1)?.[0]).toMatchObject({ rediscover: 'plans', want: '1' }),
  );
});
