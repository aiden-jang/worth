import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { SearchPage } from '../src/pages/SearchPage';
import type { SearchResult } from '../src/shared/models';

const visit: SearchResult = {
  id: 'visit',
  kind: 'log',
  itemId: 'tea',
  title: 'Tea house',
  listId: 'drinks',
  listName: 'Drinks',
  listArchived: true,
  decision: 'meh',
  visitReaction: true,
  detail: 'Tea',
  matches: { detail: 'Roasted tea', note: 'An iced drink.' },
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('archive search shows the source and matched excerpts, and changing type preserves the query', async () => {
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [] });
  vi.spyOn(api, 'search').mockImplementation(async (_query, _signal, filters) => ({
    results: filters?.scope === 'items' ? [] : [visit],
    nextOffset: null,
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
    >
      <MemoryRouter initialEntries={['/search?q=tea+iced']}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  const row = await screen.findByRole('link', { name: /Tea house/ });
  expect(row).toHaveAttribute('href', '/lists/drinks?focus=log:visit&view=1');
  for (const label of ['Drinks', 'ARCHIVED', 'Visit', 'This visit']) {
    expect(within(row).getByText(label)).toBeVisible();
  }
  expect(within(row).getByRole('img', { name: 'Meh' })).toBeVisible();
  expect(Array.from(row.querySelectorAll('mark'), (node) => node.textContent)).toEqual([
    'Tea',
    'tea',
    'iced',
  ]);

  fireEvent.click(screen.getByRole('button', { name: 'Items' }));
  await screen.findByText('No matches with this filter.');
  expect(api.search).toHaveBeenLastCalledWith(
    'tea iced',
    expect.any(AbortSignal),
    expect.objectContaining({ scope: 'items' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Search all categories' }));
  expect(await screen.findByRole('link', { name: /Tea house/ })).toBeVisible();
});
