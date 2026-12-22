import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { inboxPayload } from '../src/shared/inbox';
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
  vi.spyOn(api, 'inboxEntry').mockImplementation(async (id) => ({
    entry: {
      ...inboxPayload.parse({
        title: 'Atlas',
        memory: id === '0' ? { reaction: 'meh', happenedOn: '2025-03-15' } : null,
      }),
      id,
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
    },
  }));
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
  return { memories, records };
}
test('Home starts a draw and Discover can go back to all choices', async () => {
  const { memories } = openDiscover(true);
  fireEvent.click(await screen.findByRole('button', { name: 'See all matches' }));
  expect(memories.mock.calls[0][0].pick).toBe('all');
  expect(await screen.findByRole('heading', { name: 'Discover.' })).toBeVisible();
});
test('compare two saved records, remove a selection and switch to older plans and favorites', async () => {
  const { memories } = openDiscover();
  await screen.findByText('Atlas');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Compare');
  click('Select Atlas for comparison');
  expect(screen.getByRole('button', { name: 'Selected Atlas for comparison', pressed: true })).toBeVisible();
  click('Select Bookshop for comparison');
  const comparison = within(screen.getByRole('region', { name: 'Side by side' }));
  expect(comparison.getByText('Atlas note')).toBeVisible();
  expect(comparison.getByText('Want to try')).toBeVisible();
  expect(await comparison.findByRole('button', { name: 'Atlas · Mar 15, 2025 · Meh' })).toBeVisible();
  expect(await comparison.findByText('No entries recorded.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Select Tea for comparison' })).toBeDisabled();
  click('Remove Atlas from comparison');
  click('Select Tea for comparison');
  expect(comparison.getByText('Tea note')).toBeVisible();
  const dialog = HTMLDialogElement.prototype;
  const show = Object.getOwnPropertyDescriptor(dialog, 'showModal');
  const close = Object.getOwnPropertyDescriptor(dialog, 'close');
  try {
    Object.defineProperty(dialog, 'showModal', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = true;
      },
    });
    Object.defineProperty(dialog, 'close', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = false;
      },
    });
    click('Filters');
    fireEvent.change(screen.getByRole('combobox', { name: 'Rediscover' }), { target: { value: 'favorite' } });
    click('Show results');
    await waitFor(() =>
      expect(memories.mock.calls.at(-1)?.[0]).toMatchObject({ rediscover: 'favorites', call: 'favorite' }),
    );
    expect(comparison.getByText('Tea note')).toBeVisible();
    click('Filters · 1');
    fireEvent.change(screen.getByRole('combobox', { name: 'Rediscover' }), { target: { value: 'want' } });
    click('Show results');
    await waitFor(() =>
      expect(memories.mock.calls.at(-1)?.[0]).toMatchObject({ rediscover: 'plans', want: '1' }),
    );

    expect(comparison.getByText('Bookshop note')).toBeVisible();
    click('Clear comparison');
    expect(comparison.getByText('Select two choices to compare.')).toBeVisible();
    click('Done');
    expect(screen.queryByRole('region', { name: 'Side by side' })).toBeNull();
  } finally {
    cleanup();
    if (show) Object.defineProperty(dialog, 'showModal', show);
    else Reflect.deleteProperty(dialog, 'showModal');
    if (close) Object.defineProperty(dialog, 'close', close);
    else Reflect.deleteProperty(dialog, 'close');
  }
});

test('comparison retains the first choice through no matches, different results and a pick detour', async () => {
  const { memories, records } = openDiscover();
  await screen.findByText('Atlas');

  memories.mockImplementation(async (filter) => {
    const matches = records.filter((record: MemoryRecord) => record.title.toLowerCase().includes(filter.q));
    return { records: matches, total: matches.length, nextOffset: null };
  });
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Compare');
  click('Select Atlas for comparison');
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'unmatched' } });
  await screen.findByText('Nothing here yet.');
  const pair = () => within(screen.getByRole('region', { name: 'Side by side' }));
  expect(pair().getByText('Atlas note')).toBeVisible();
  fireEvent.change(search, { target: { value: 'bookshop' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Select Bookshop for comparison' }));
  expect(
    pair()
      .getAllByRole('heading')
      .map((h) => h.textContent?.trim()),
  ).toEqual(['Atlas', 'Bookshop']);
  click('Pick for me');
  await screen.findByText('Why this pick');
  expect(screen.queryByRole('button', { name: /for comparison$/ })).toBeNull();
  click('See all matches');
  expect(pair().getByText('Comparing two choices')).toBeVisible();
});
