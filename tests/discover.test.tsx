import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { visitContext } from '../src/shared/visit-context';
import { inboxPayload } from '../src/shared/inbox';
import { api } from '../src/api';
import { ChoosePage } from '../src/pages/ChoosePage';
import type { MemoryRecord } from '../src/shared/memories';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function openDiscover(pickOnOpen = false, suggest = false) {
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
  const memories = vi.spyOn(api, 'memories').mockResolvedValue({
    records,
    total: 3,
    nextOffset: null,
    suggestion: suggest ? { ...records[0], id: 'older', title: 'Harbor Books' } : undefined,
  });
  vi.spyOn(api, 'inboxEntry').mockImplementation(async (id) => ({
    entry: {
      ...inboxPayload.parse({
        title:
          id === 'older' ? 'Harbor Books' : (records.find((record) => record.id === id)?.title ?? 'Atlas'),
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
test('replacing one selection keeps the other choice on its original side', async () => {
  openDiscover();
  await screen.findByText('Atlas');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Compare');
  click('Select Atlas for comparison');
  expect(screen.getByRole('button', { name: 'Selected Atlas for comparison', pressed: true })).toBeVisible();
  click('Select Bookshop for comparison');
  const comparison = () => within(screen.getByRole('region', { name: 'Side by side' }));
  expect(comparison().getByText('Atlas note')).toBeVisible();
  expect(comparison().getByText('Want to try')).toBeVisible();
  expect(await comparison().findByRole('button', { name: 'Atlas · Mar 15, 2025 · Meh' })).toBeVisible();
  expect(await comparison().findByText('No entries recorded.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Select Tea for comparison' })).toBeDisabled();
  click('Replace Atlas in comparison');
  click('Select Tea for comparison');
  expect(
    comparison()
      .getAllByRole('heading')
      .map((h) => h.textContent?.trim()),
  ).toEqual(['Tea', 'Bookshop']);
  click('Replace Tea in comparison');
  expect(comparison().getByText('Bookshop note')).toBeVisible();
  click('Remove Bookshop from comparison');
  expect(comparison().getByText('Select two choices to compare.')).toBeVisible();
});

test('completing and clearing a comparison puts focus back at the next action', async () => {
  openDiscover();
  await screen.findByText('Atlas');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Compare');
  click('Select Atlas for comparison');
  click('Select Bookshop for comparison');
  expect(screen.getByRole('region', { name: 'Side by side' })).toHaveFocus();
  click('Clear comparison');
  await waitFor(() => expect(screen.getByRole('searchbox')).toHaveFocus());
});

test('browsing Discover returns to the original suggestion, saved row or plan', async () => {
  await withFilterDialog(async () => {
    openDiscover(false, true);
    for (const name of ['Harbor Books', 'Atlas', 'Bookshop']) {
      if (name === 'Bookshop') fireEvent.click(screen.getByRole('button', { name: 'Want to try' }));
      const opener = await screen.findByRole('link', { name });
      fireEvent.click(opener);
      const dialog = await screen.findByRole('dialog', { name });
      expect(within(dialog).queryByRole('textbox')).toBeNull();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close details' }));
      await waitFor(() => expect(opener).toHaveFocus());
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Want to try', pressed: true })).toBeVisible();
  });
});

test('comparison titles and list rows open in place and return to the same choices', async () => {
  await withFilterDialog(async () => {
    openDiscover();
    const row = await screen.findByRole('link', { name: 'Atlas' });
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Compare');
    click('Select Atlas for comparison');
    click('Select Bookshop for comparison');
    const pair = screen.getByRole('region', { name: 'Side by side' });
    const link = within(pair).getByRole('link', { name: 'Atlas' });
    expect(link).toHaveAttribute('href', '/inbox?focus=0&view=1');
    for (const opener of [link, row]) {
      fireEvent.click(opener);
      const dialog = await screen.findByRole('dialog', { name: 'Atlas' });
      fireEvent.click(within(dialog).getByRole('button', { name: /Close/ }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(within(pair).getAllByRole('heading')).toHaveLength(2);
      await waitFor(() => expect(opener).toHaveFocus());
    }
  });
});

async function withFilterDialog(check: () => Promise<void>) {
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
    await check();
  } finally {
    cleanup();
    if (show) Object.defineProperty(dialog, 'showModal', show);
    else Reflect.deleteProperty(dialog, 'showModal');
    if (close) Object.defineProperty(dialog, 'close', close);
    else Reflect.deleteProperty(dialog, 'close');
  }
}

test('the location filter applies to picks and clears from the filter sheet', async () => {
  const { memories } = openDiscover();
  await screen.findByText('Atlas');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  await withFilterDialog(async () => {
    click('Filters');
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: '  Soho  ' } });
    click('Show results');
    await waitFor(() => expect(memories.mock.calls.at(-1)?.[0]).toMatchObject({ location: 'Soho' }));
    click('Pick for me');
    await waitFor(() =>
      expect(memories.mock.calls.at(-1)?.[0]).toMatchObject({ location: 'Soho', pick: 'all' }),
    );
    click('See all matches');
    click('Filters · 1');
    click('Clear all');
    expect(screen.getByLabelText('Location')).toHaveValue('');
    click('Show results');
    await waitFor(() => expect(memories.mock.calls.at(-1)?.[0]).toMatchObject({ location: '' }));
  });
});

test('older plans and favorites preserve both compared records', async () => {
  const { memories } = openDiscover();
  await screen.findByText('Atlas');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Compare');
  click('Select Tea for comparison');
  click('Select Bookshop for comparison');
  const comparison = within(screen.getByRole('region', { name: 'Side by side' }));
  await withFilterDialog(async () => {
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
  });
});

test('comparison needs two matches to start and remains available after clearing a filter', async () => {
  const { memories, records } = openDiscover();
  await screen.findByText('Atlas');
  memories.mockResolvedValueOnce({ records: [records[0]], total: 1, nextOffset: null });
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Atlas' } });
  await screen.findByText('1 saved choice');
  expect(screen.queryByRole('button', { name: 'Compare' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Pick for me' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(await screen.findByRole('button', { name: 'Compare' })).toBeEnabled();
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
  expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();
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
  const panel = screen.getByRole('region', { name: 'Side by side' });
  const queryAtFocus = vi.fn();
  vi.spyOn(panel, 'focus').mockImplementation(() => {
    queryAtFocus((screen.getByRole('searchbox') as HTMLInputElement).value);
  });
  click('Clear filters');
  await waitFor(() => expect(queryAtFocus).toHaveBeenCalledWith(''));
});

test('shows a linked old favorite outside the loaded page only while browsing', async () => {
  openDiscover(false, true);
  const suggestion = await screen.findByRole('link', { name: 'Harbor Books' });
  expect(suggestion).toHaveAttribute('href', '/inbox?focus=older&view=1');
  expect(screen.getByText('Saved in January 2025')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
  expect(screen.queryByText('Harbor Books')).toBeNull();
});
test('comparison keeps the saved edition separate from the latest Unfiled experience', async () => {
  const { records } = openDiscover();
  records[0].note = '';
  records[0].version = 'Hardcover';
  vi.mocked(api.inboxEntry).mockImplementation(async (id) => ({
    entry: {
      ...inboxPayload.parse({ title: 'Example' }),
      id,
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
      visits: [
        {
          id: id + '-last',
          happenedOn: '2026-01-02',
          context: visitContext.parse({ version: 'Audio', location: 'Train' }),
          note: id === '0' ? '' : 'For the commute.',
          createdAt: 2,
          photo: null,
        },
      ],
    },
  }));
  await screen.findByText('Atlas');
  for (const name of ['Compare', 'Select Atlas for comparison', 'Select Tea for comparison'])
    fireEvent.click(screen.getByRole('button', { name }));
  const pair = within(screen.getByRole('region', { name: 'Side by side' }));
  expect(await pair.findByText('Audio · Train')).toBeVisible();
  expect(pair.getByText('Hardcover')).toBeVisible();
  expect(await pair.findByText('For the commute.')).toBeVisible();
  expect(pair.getAllByText('Audio · Train')).toHaveLength(1);
  expect(pair.queryByText('No note')).toBeNull();
});

test('compares overall calls separately from the latest rated experiences and keeps unrated gaps', async () => {
  const { records } = openDiscover();
  records[2].reaction = 'favorite';
  vi.mocked(api.inboxEntry).mockImplementation(async (id) => ({
    entry: {
      ...inboxPayload.parse({ title: 'Example' }),
      id,
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
      visits: (id === '0'
        ? (['favorite', 'favorite', 'meh'] as const)
        : (['meh', null, 'favorite'] as const)
      ).map((reaction, n) => ({
        id: id + 'v' + n,
        happenedOn: '2025-02-0' + (3 - n),
        context: visitContext.parse({ reaction }),
        note: '',
        createdAt: 1,
        photo: null,
      })),
    },
  }));
  await screen.findByText('Atlas');
  for (const name of ['Compare', 'Select Atlas for comparison', 'Select Tea for comparison'])
    fireEvent.click(screen.getByRole('button', { name }));
  const comparison = () => within(screen.getByRole('region', { name: 'Side by side' }));
  expect(await comparison().findByText('Same overall call · Different last entries')).toBeVisible();
  expect(comparison().getByText('Meh → Favorite')).toBeVisible();
  expect(comparison().getByText('Last 2 entries')).toBeVisible();
  expect(comparison().queryByText('Favorite → Meh')).toBeNull();
  expect(comparison().getAllByText('Soho · 3 entries')).toHaveLength(2);
});
