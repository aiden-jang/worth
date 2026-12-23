import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { PatternsPage } from '../src/pages/PatternsPage';
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function openPage(url: string) {
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [] });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })}
    >
      <MemoryRouter initialEntries={[url]}>
        <PatternsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
test('Memories shows saves when there are no visits and keeps searches in that mode', async () => {
  const request = vi.spyOn(api, 'memories').mockImplementation(async (filter) => {
    const records: import('../src/shared/memories').MemoryRecord[] =
      filter.mode === 'saved' && !filter.q
        ? [
            {
              id: 'r',
              itemId: 'r',
              listId: 'l',
              listName: 'Books',
              title: 'Birds',
              note: '',
              date: '2025-05-12',
              kind: 'saved',
              location: '',
              order: '',
              reaction: null,
              hasPhoto: false,
            },
          ]
        : [];
    return { records, total: records.length, nextOffset: null };
  });
  openPage('/patterns');
  // Wait for both the empty experience query and the saved-record fallback.
  expect(await screen.findByText('1 saved thing')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Birds' })).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'none' } });
  expect(await screen.findByText('No matches.')).toBeVisible();
  expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ mode: 'saved', q: 'none' });
  fireEvent.click(screen.getByText('Experiences'));
  expect(await screen.findByText('No matches.')).toBeVisible();
  expect(request.mock.calls.at(-1)?.[0]).toMatchObject({ mode: 'visits', q: 'none' });
});
test.each(['?mode=visits', '?q=coffee', '?from=2026-01-01'])(
  'respects an explicit experience request %s',
  async (suffix) => {
    const request = vi.spyOn(api, 'memories').mockResolvedValue({ records: [], total: 0, nextOffset: null });
    openPage('/patterns' + suffix);
    expect(await screen.findByText(/No matches\.|No dated experiences yet\./)).toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Experiences')).toHaveAttribute('aria-pressed', 'true');
  },
);
test('Insights shows one chronological story with the underlying dates and a single record link', async () => {
  const record = {
    itemId: 'c',
    listId: 'l',
    title: 'Daybreak',
    visits: 4,
    lastDate: '2026-01-03',
    favorites: 2,
  };
  vi.spyOn(api, 'patterns').mockResolvedValue({
    totalRecords: 5,
    favoriteCount: 1,
    mehCount: 0,
    notAgainCount: 0,
    revisitCount: 4,
    rankedItemCount: 0,
    totalCollections: 1,
    mostReturned: null,
    newestCollection: null,
    lastTouchedCollection: null,
    mostKeptCollection: null,
  });
  vi.spyOn(api, 'preferences').mockResolvedValue({
    groups: [],
    returns: [record],
    rediscover: [],
    change: {
      ...record,
      split: 2,
      hasPhoto: false,
      history: [
        { date: '2025-12-30', reaction: 'meh' },
        { date: '2025-12-31', reaction: 'meh', id: 'v1', note: 'Too loud.' },
        { date: '2026-01-01', reaction: 'favorite', id: 'v2', note: 'A quiet table.' },
        { date: '2026-01-03', reaction: 'favorite' },
      ],
    },
  });
  openPage('/patterns?view=insights');
  expect(
    await screen.findByText('You rated your first two visits Meh. The next two were all Favorites.'),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Daybreak' })).toHaveAttribute(
    'href',
    '/lists/l?focus=item:c&view=1',
  );
  expect(screen.queryByText('Back for another')).toBeNull();
  expect(screen.getByText('“Too loud.”').closest('a')).toHaveAttribute(
    'href',
    '/lists/l?focus=log:v1&view=1',
  );
  expect(screen.getByText('“A quiet table.”').closest('a')).toHaveAttribute(
    'href',
    '/lists/l?focus=log:v2&view=1',
  );
  const summary = screen.getByText('See all 4 visits');
  fireEvent.click(summary);
  expect(within(summary.closest('details')!).getByText('Dec 30, 2025')).toBeVisible();
  expect(screen.getByText('Jan 3, 2026')).toBeVisible();
});
