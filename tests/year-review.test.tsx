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
function openReview() {
  const request = vi.spyOn(api, 'yearReview').mockImplementation(async (year) => ({
    year,
    years: ['2024', '2023'],
    saved: year === '2024' ? 1 : 0,
    visits: year === '2024' ? 2 : 0,
    favorites: year === '2024' ? 1 : 0,
    finds: [{ id: 'abc', listId: null, title: 'Private find' }],
    mostVisited: { id: 'cafe', title: 'Private cafe', listId: 'places', visits: 2 },
    months: [{ month: '2024-02', visits: 2, favorites: 1, saved: 1 }],
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })}
    >
      <MemoryRouter initialEntries={['/patterns?view=year&year=2024']}>
        <PatternsPage />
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
  const request = openReview();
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
  fireEvent.click(screen.getByText('Preview share'));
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
