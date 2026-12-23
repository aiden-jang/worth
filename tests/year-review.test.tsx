import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { PatternsPage } from '../src/pages/PatternsPage';
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function ReviewDestination() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
}

function openReview(withPhotos = false, unfiled = false) {
  const request = vi.spyOn(api, 'yearReview').mockImplementation(async (year) => ({
    year,
    years: ['2024', '2023'],
    saved: year === '2024' ? 1 : 0,
    visits: year === '2024' ? 2 : 0,
    favorites: year === '2024' ? 1 : 0,
    finds: [
      { id: 'abc', listId: null, title: 'Private find', photo: withPhotos ? '/api/inbox/abc/photo' : null },
    ],
    mostVisited: {
      id: 'cafe',
      title: 'Private cafe',
      photo: withPhotos ? '/api/items/cafe/photo' : null,
      listId: unfiled ? null : 'places',
      visits: 2,
    },
    months: [
      {
        month: '2024-02',
        visits: 2,
        favorites: 1,
        saved: 1,
        highlight: {
          id: 'visit1',
          kind: 'unfiled-visit' as const,
          itemId: 'abc',
          listId: null,
          title: 'Bookshop',
          date: '2024-02-29',
          note: 'Private memory',
          hasPhoto: false,
        },
      },
    ],
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })}
    >
      <MemoryRouter initialEntries={['/patterns?view=year&year=2024']}>
        <Routes>
          <Route path="/patterns" element={<PatternsPage />} />
          <Route path="*" element={<ReviewDestination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return request;
}
test('review links to exact dates, originals and saved Favorites and exports only the previewed totals', async () => {
  const fillText = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillText,
    fillRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
  const request = openReview(true);
  fireEvent.click(await screen.findByText('Month by month'));
  expect(document.querySelectorAll('.year-slip img')).toHaveLength(2);
  expect(await screen.findByRole('heading', { name: '2024 in Worth.' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'February · 2 visits' })).toHaveAttribute(
    'href',
    '/patterns/remember?mode=visits&from=2024-02-01&to=2024-02-29',
  );
  expect(screen.getByRole('link', { name: '1 favorite' })).toHaveAttribute(
    'href',
    '/patterns/remember?mode=saved&from=2024-01-01&to=2024-12-31&call=favorite',
  );
  expect(screen.getByRole('link', { name: 'Private find' })).toHaveAttribute(
    'href',
    '/inbox?focus=abc&view=1',
  );
  expect(screen.getByRole('link', { name: /Private cafe/ })).toHaveAttribute(
    'href',
    '/lists/places?focus=item:cafe&view=1',
  );
  expect(screen.getByRole('link', { name: /Bookshop.*Feb 29.*Private memory/ })).toHaveAttribute(
    'href',
    '/inbox?focus=abc&view=1&visit=visit1',
  );
  fireEvent.click(screen.getByText('Preview share'));
  expect(screen.queryByText(/Private memory/)).toBeNull();
  const preview = within(screen.getByRole('region', { name: 'Share preview' }));
  expect(preview.getByRole('link')).toHaveAttribute('href', preview.getByRole('img').getAttribute('src'));
  expect(fillText.mock.calls.map(([value]) => value)).toEqual([
    'worth',
    '2024 in Worth.',
    'Saved',
    '1',
    'Favorites',
    '1',
    'Visits',
    '2',
  ]);
  expect(screen.queryByText('Private find')).toBeNull();
  fireEvent.change(screen.getByLabelText('Review year'), { target: { value: '2023' } });
  expect(await screen.findByText(/No saves or visits in 2023/)).toBeVisible();
  expect(screen.queryByText('Download PNG')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

test('Back reopens the selected month and returns to its highlight or count', async () => {
  openReview(true);
  const summary = await screen.findByText('Month by month');
  fireEvent.click(summary);
  for (const name of [/Bookshop.*Feb 29/, /February · 2 visits/]) {
    const link = screen.getByRole('link', { name });
    fireEvent.click(link);
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    const month = await screen.findByText('Month by month');
    expect(month.closest('details')).toHaveAttribute('open');
    expect(screen.getByRole('link', { name })).toHaveFocus();
    expect(screen.getByLabelText('Review year')).toHaveValue('2024');
  }
});

test('the most revisited Unfiled find links to its reader', async () => {
  openReview(false, true);
  expect(await screen.findByRole('link', { name: /Private cafe/ })).toHaveAttribute(
    'href',
    '/inbox?focus=cafe&view=1',
  );
});

test('an unavailable photo leaves records, dates and the other photos usable', async () => {
  openReview(true);
  const summary = await screen.findByText('Month by month');
  expect(summary.closest('details')).not.toHaveAttribute('open');
  fireEvent.error(document.querySelector('.hero-shot img')!);
  expect(screen.getByRole('link', { name: 'Private cafe' })).toBeVisible();
  expect(document.querySelectorAll('.year-slip img')).toHaveLength(1);
  fireEvent.error(document.querySelector('.finds img')!);
  expect(screen.queryByText('Month by month')).toBeNull();
  expect(screen.getByRole('link', { name: 'February · 2 visits' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Private find' })).toBeVisible();
});
test('a text-only year keeps the monthly links visible', async () => {
  openReview();
  expect(await screen.findByRole('link', { name: 'February · 2 visits' })).toBeVisible();
  expect(screen.queryByText('Month by month')).toBeNull();
});
