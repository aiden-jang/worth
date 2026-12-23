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
  for (const label of ['Drinks', 'ARCHIVED', 'This visit']) {
    expect(within(row).getByText(label)).toBeVisible();
  }
  expect(within(row).queryByText('Visit')).toBeNull();
  expect(within(row).getByRole('img', { name: 'Meh' })).toBeVisible();
  expect(Array.from(row.querySelectorAll('mark'), (node) => node.textContent)).toEqual([
    'Tea',
    'tea',
    'iced',
  ]);

  fireEvent.click(screen.getByRole('button', { name: 'Visits' }));
  await screen.findByRole('button', { name: 'Remove Visits filter' });
  expect(api.search).toHaveBeenLastCalledWith(
    'tea iced',
    expect.any(AbortSignal),
    expect.objectContaining({ scope: 'logs' }),
  );
  expect(await screen.findByRole('link', { name: /Tea house/ })).toBeVisible();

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

test('a dated visit without a reaction remains labeled as a visit on Unfiled and collection rows', async () => {
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [] });
  vi.spyOn(api, 'search').mockResolvedValue({
    results: [
      {
        ...visit,
        title: 'A later visit',
        kind: 'inbox',
        listId: '',
        listName: 'Unfiled',
        visitId: 'later',
        itemId: null,
        decision: undefined,
      },
      { ...visit, title: 'A collection entry', kind: 'log', itemId: null, decision: undefined },
    ],
    nextOffset: null,
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
    >
      <MemoryRouter initialEntries={['/search?basis=visit&call=none']}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  for (const name of [/A later visit/, /A collection entry/]) {
    const link = await screen.findByRole('link', { name });
    expect(within(link).getByText('Visit')).toBeVisible();
    expect(within(link).queryByText('Activity')).toBeNull();
  }
});

test('filtered visits to the same Unfiled find open distinct history rows', async () => {
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [] });
  vi.spyOn(api, 'search').mockResolvedValue({
    results: ['first', 'second'].map((visitId) => ({
      ...visit,
      kind: 'inbox' as const,
      visitId,
      id: 'same',
      listId: '',
      itemId: null,
      listName: 'Unfiled',
      date: '2025-01-15',
      location: 'Queens',
    })),
    nextOffset: null,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/search?basis=visit&location=Queens&from=2025-01-01&to=2025-01-31']}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const links = await screen.findAllByRole('link', { name: /Tea house/ });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/inbox?focus=same&view=1&visit=first',
    '/inbox?focus=same&view=1&visit=second',
  ]);
  expect(api.search).toHaveBeenCalledWith(
    '',
    expect.any(AbortSignal),
    expect.objectContaining({ basis: 'visit', location: 'Queens', from: '2025-01-01', to: '2025-01-31' }),
  );
});
