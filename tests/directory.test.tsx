import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { ListsPage } from '../src/pages/ListsPage';
import type { ListSummary } from '../src/shared/models';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Folder() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate(-1)}>Browser back</button>
      <Link to="/lists" state={{ focusCollection: '0' }}>
        Collections
      </Link>
      <Link to="/lists">Start over</Link>
    </>
  );
}

function openDirectory() {
  const lists: ListSummary[] = ['Books', 'Movies', 'Restaurants', 'Trips', 'Workout'].map((name, i) => ({
    id: String(i),
    name,
    description: i === 2 ? 'Dinner in Paris' : '',
    itemCount: i + 1,
    kind: i === 4 ? 'activity' : 'collection',
    logCount: 0,
    rankedCount: 0,
    favoriteCount: 0,
    hasCoverPhoto: false,
    updatedAt: i,
  }));
  vi.spyOn(api, 'lists').mockResolvedValue({ lists });
  vi.spyOn(api, 'archivedLists').mockResolvedValue({ lists: [{ ...lists[0], archived: true }] });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })}
    >
      <MemoryRouter initialEntries={['/lists']}>
        <Routes>
          <Route path="/lists" element={<ListsPage />} />
          <Route path="/lists/:id" element={<Folder />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const search = () => screen.getByRole('searchbox', { name: 'Find a collection' });
const filter = (value: string) => fireEvent.change(search(), { target: { value } });
const books = () => screen.getByRole('link', { name: /Books/ });
const button = (name: string) => screen.getByRole('button', { name });

test('the directory counts only visible folders and items, including description matches and archived searches', async () => {
  openDirectory();
  await screen.findByText('4 collections · 10 items');
  filter('  PARIS ');
  expect(screen.getByRole('status')).toHaveTextContent('1 of 4 collections · 3 items');
  filter('books');
  expect(screen.getByRole('status')).toHaveTextContent('1 of 4 collections · 1 item');
  fireEvent.click(button('Archived'));
  await screen.findByText('1 of 1 collection · 1 item');
  filter('no such name');
  expect(screen.getByRole('status')).toHaveTextContent('0 of 1 collection · 0 items');
  fireEvent.click(button('Clear search'));
  expect(search()).toHaveFocus();
  expect(screen.getByText(/unarchive it/)).toBeVisible();
});

test('Back and the collection breadcrumb restore the right folder once without taking focus on a fresh visit', async () => {
  openDirectory();
  await screen.findByRole('searchbox');
  filter('book');
  fireEvent.click(books());
  fireEvent.click(button('Browser back'));
  await waitFor(() => expect(books()).toHaveFocus());
  expect(search()).toHaveValue('book');
  fireEvent.click(books());
  fireEvent.click(screen.getByRole('link', { name: 'Collections' }));
  await waitFor(() => expect(books()).toHaveFocus());
  fireEvent.click(books());
  fireEvent.click(screen.getByRole('link', { name: 'Start over' }));
  await screen.findByText('Books');
  expect(books()).not.toHaveFocus();
  filter('');
});

test('closing a draft opened in Archived preserves the directory and its filter', async () => {
  openDirectory();
  await screen.findByRole('searchbox');
  filter('book');
  fireEvent.click(button('Archived'));
  await screen.findByText('1 of 1 collection · 1 item');
  const create = () => button('New collection');
  const close = () => fireEvent.click(button('Close'));
  fireEvent.click(create());
  close();
  await waitFor(() => expect(create()).toHaveFocus());
  expect(button('Archived')).toHaveAttribute('aria-pressed', 'true');
  expect(search()).toHaveValue('book');
  filter('');
});
