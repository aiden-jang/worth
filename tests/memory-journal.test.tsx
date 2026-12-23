import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { MemoryPage } from '../src/pages/MemoryPage';
import type { MemoryRecord } from '../src/shared/memories';

const visit: MemoryRecord = {
  id: 'visit',
  itemId: 'place',
  listId: '11111111-1111-4111-8111-111111111111',
  listName: 'Places',
  title: 'The café',
  note: 'Take the window seat.',
  date: '2026-03-01',
  kind: 'visit',
  location: 'Brooklyn',
  order: 'Latte',
  reaction: 'meh',
  hasPhoto: true,
};

function setup(path: string) {
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <MemoryPage embedded={path === '/patterns'} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('Look back keeps the latest visit and its source together and shows a text feature if the photo fails', async () => {
  const activity: MemoryRecord = {
    ...visit,
    id: 'walk',
    kind: 'activity',
    title: 'Walk',
    reaction: null,
    hasPhoto: false,
  };
  vi.spyOn(api, 'memories').mockResolvedValue({ records: [visit, activity], total: 2, nextOffset: null });
  const { container } = setup('/patterns');
  const link = await screen.findByRole('link', { name: 'The café' });
  expect(link).toHaveAccessibleDescription(/Visit · March 1, 2026 · Places · Brooklyn · Latte/);
  const feature = link.closest('.wh-feature')!;
  expect(link).toHaveAttribute('href', '/lists/' + visit.listId + '?focus=log:visit&view=1');
  expect(feature).toHaveTextContent('March 1, 2026');
  expect(feature).toHaveTextContent('Brooklyn · Latte');
  expect(feature).toHaveTextContent('this time');
  expect(screen.getByRole('heading', { name: 'Earlier' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'All memories' })).toHaveAttribute(
    'href',
    '/patterns/remember?mode=saved',
  );
  expect(container.querySelectorAll('.wh-call')).toHaveLength(1);
  const image = screen.getByAltText('Saved photo for The café');
  expect(image).toHaveAttribute('src', '/api/logs/visit/photo');
  fireEvent.error(image);
  expect(feature).toHaveClass('wh-text-only');
  expect(feature.querySelector('img')).toBeNull();
});

function MemoryDestination() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
}

test('returning to a memory focuses the matching date when names repeat', async () => {
  const earlier = { ...visit, id: 'old', date: '2026-02-25', hasPhoto: false };
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [] });
  vi.spyOn(api, 'memories').mockResolvedValue({ records: [visit, earlier], total: 2, nextOffset: null });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })}
    >
      <MemoryRouter initialEntries={['/patterns/remember?q=cafe']}>
        <Routes>
          <Route path="/patterns/remember" element={<MemoryPage />} />
          <Route path="/lists/:id" element={<MemoryDestination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const source = async () => (await screen.findAllByRole('link', { name: visit.title }))[1];
  const older = await source();
  expect(older).toHaveAccessibleDescription(/February 25/);
  fireEvent.click(older);
  fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
  expect(await source()).toHaveFocus();
  expect(screen.getByLabelText('Find a name, place or note')).toHaveValue('cafe');
});

test('saved months retain loaded rows on failure and retry only the missing page', async () => {
  const plan: MemoryRecord = {
    ...visit,
    kind: 'saved',
    id: 'place',
    reaction: null,
    wantToTry: true,
    hasPhoto: false,
  };
  const calls = vi
    .spyOn(api, 'memories')
    .mockResolvedValueOnce({ records: [plan], total: 2, nextOffset: 50 })
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce({
      records: [{ ...plan, id: 'older', itemId: 'older', date: '2026-02-28', title: 'Park' }],
      total: 2,
      nextOffset: null,
    });
  setup('/patterns/remember?mode=saved');
  expect(await screen.findByRole('heading', { name: 'March 2026' })).toBeVisible();
  expect(screen.getByText('Want to try')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('2 items · By date first saved (UTC)');
  fireEvent.click(screen.getByRole('button', { name: 'Show older records' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load older records.');
  expect(screen.getByRole('link', { name: 'The café' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'February 2026' })).toBeVisible();
  expect(calls.mock.calls.map(([filter]) => filter.offset)).toEqual([0, 50, 50]);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('invalid dates never fetch, and correcting them retains the mode, archive and supporting filters', async () => {
  vi.spyOn(api, 'archivedLists').mockResolvedValue({ lists: [] });
  const calls = vi.spyOn(api, 'memories').mockResolvedValue({ records: [], total: 0, nextOffset: null });
  setup(
    '/patterns/remember?mode=saved&q=latte&list=inbox&archived=1&type=Coffee&from=2026-03-02&to=2026-03-01',
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Choose valid dates');
  expect(calls).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Saved things' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByLabelText('Through'), { target: { value: '2026-03-03' } });
  await waitFor(() =>
    expect(calls).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mode: 'saved',
        q: 'latte',
        list: 'inbox',
        archived: '1',
        type: 'Coffee',
        from: '2026-03-02',
        to: '2026-03-03',
      }),
      expect.any(AbortSignal),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await waitFor(() =>
    expect(calls).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mode: 'saved',
        q: 'latte',
        list: '',
        archived: '0',
        type: '',
        from: '',
        to: '',
      }),
      expect.any(AbortSignal),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus();
  fireEvent.click(await screen.findByRole('button', { name: 'Clear all' }));
  expect(screen.getByRole('searchbox')).toHaveFocus();
  expect(screen.getByRole('searchbox')).toHaveValue('');
});
