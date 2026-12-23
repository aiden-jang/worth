import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ReactNode } from 'react';
import { api } from '../src/api';
import { QuickEntry } from '../src/components/QuickEntry';
import { TryReview } from '../src/components/TryReview';
import { CollectionView } from '../src/components/CollectionView';
import { HomeReminders } from '../src/components/HomeReminders';
import { ActivityCalendarPage } from '../src/pages/ActivityCalendarPage';
import { RetrospectivePage } from '../src/pages/RetrospectivePage';
import { ArchivePage } from '../src/pages/ArchivePage';
import { loadHomeReminder } from '../src/shared/home-reminders';
import { inboxPayload } from '../src/shared/inbox';
import { today } from '../src/format';
import type { MemoryFilter, MemoryPage, MemoryRecord } from '../src/shared/memories';
import type { Item, ListDetail } from '../src/shared/models';

const list: ListDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Drinks',
  kind: 'collection',
  description: '',
  artwork: null,
  itemCount: 3,
  logCount: 0,
  rankedCount: 1,
  favoriteCount: 1,
  hasCoverPhoto: false,
  rankedIds: ['22222222-2222-4222-8222-222222222222'],
  rankRevision: 1,
  updatedAt: 1,
};
const item: Item = {
  id: list.rankedIds[0],
  listId: list.id,
  title: 'Waiting coffee',
  type: '',
  note: 'Keep this note',
  decision: null,
  wantToTry: true,
  startedOn: null,
  endedOn: null,
  hasPhoto: false,
  createdAt: 1,
  updatedAt: 1,
  logCount: 0,
  lastLoggedOn: null,
};
const base: MemoryRecord = {
  id: 'old-favorite',
  itemId: 'old-favorite',
  listId: list.id,
  listName: list.name,
  title: 'Old favorite',
  note: '',
  date: '2025-01-01',
  kind: 'saved',
  location: '',
  order: '',
  reaction: 'favorite',
  hasPhoto: false,
  wantToTry: false,
};
function archive() {
  return [
    { ...base },
    {
      ...base,
      id: 'waiting',
      itemId: 'waiting',
      title: 'Still to try',
      date: '2026-11-01',
      reaction: null,
      wantToTry: true,
    },
    {
      ...base,
      id: 'recent',
      itemId: 'a-saved-item',
      title: 'A recent visit',
      date: '2026-11-10',
      kind: 'visit',
      reaction: 'meh',
    },
  ] as MemoryRecord[];
}
function reader(records: MemoryRecord[]) {
  return vi.fn(async (filter: MemoryFilter): Promise<MemoryPage> => {
    const matching = records.filter(
      (record) =>
        (filter.mode === 'saved'
          ? ['saved', 'unfiled'].includes(record.kind)
          : !['saved', 'unfiled'].includes(record.kind)) &&
        (!filter.experiences || ['visit', 'unfiled-visit'].includes(record.kind)) &&
        (!filter.id || record.id === filter.id) &&
        (!filter.call || record.reaction === filter.call) &&
        (!filter.want || !!record.wantToTry === (filter.want === '1')) &&
        (!filter.from || record.date >= filter.from) &&
        (!filter.to || record.date <= filter.to),
    );
    return {
      records: matching.slice(filter.offset, filter.offset + 50),
      total: matching.length,
      nextOffset: filter.offset + 50 < matching.length ? filter.offset + 50 : null,
    };
  });
}
const dialogMethods = {
  showModal: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal'),
  close: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close'),
};
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(api, 'items').mockResolvedValue({ items: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const [name, descriptor] of Object.entries(dialogMethods)) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});
function setup(children: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  client.setQueryData(['workspace', list.id], { workspace: { rankings: [], views: [] }, revision: 0 });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

test.each(['calendar', 'period'])('saving from the open %s refreshes the same selection', async (view) => {
  const scroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  try {
    vi.spyOn(api, 'lists').mockResolvedValue({ lists: [list] });
    const calendar = vi
      .spyOn(api, 'calendar')
      .mockImplementation(async (filter) => ({ filter, days: [], entries: [], next: null }));
    const period = vi.spyOn(api, 'retrospective').mockImplementation(async (filter) => ({
      period: filter,
      scopeName: 'All collections and Unfiled',
      readAt: new Date().toISOString(),
      counts: { kept: 0, revisits: 0, activity: 0 },
      kept: [],
      logs: [],
    }));
    const create = vi.spyOn(api, 'createInbox').mockImplementation(async (payload) => ({
      entry: { ...payload, id: item.id, revision: 0, createdAt: 1, updatedAt: 1 },
    }));
    const { client } = setup(view === 'calendar' ? <ActivityCalendarPage /> : <RetrospectivePage />);
    const show = screen.getByRole('button', {
      name: view === 'calendar' ? 'Show calendar' : 'Show this period',
    });
    await waitFor(() => expect(show).toBeEnabled());
    fireEvent.click(show);
    const current = view === 'calendar' ? calendar : period;
    await waitFor(() => expect(current).toHaveBeenCalledTimes(1));
    const selected = current.mock.calls[0][0];
    await waitFor(() => expect(client.isFetching()).toBe(0));
    const saved = vi.fn();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <QuickEntry lists={[list]} initialListId="inbox" onClose={() => {}} onSaved={saved} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Coffee by the river' } });
    const button = screen.getByRole('button', { name: /^(Quick save|Save item|Save)$/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(current).toHaveBeenCalledTimes(2));
    expect(current.mock.calls[1][0]).toEqual(selected);
  } finally {
    if (scroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scroll);
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

test('Want to try is visible during capture and parks an unsaved opinion until the choice is reversed', async () => {
  const create = vi.spyOn(api, 'createInbox').mockImplementation(async (payload) => ({
    entry: { ...payload, id: item.id, revision: 0, createdAt: 1, updatedAt: 1 },
  }));
  setup(<QuickEntry lists={[list]} initialListId="inbox" onClose={() => {}} onSaved={() => {}} />);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Some future coffee' } });
  fireEvent.click(screen.getByRole('button', { name: 'More details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Favorite' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Want to try/ }));
  for (const name of ['Favorite', 'Meh', 'Not again'])
    expect(screen.getByRole('button', { name })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Want to try/ }));
  expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('checkbox', { name: /Want to try/ }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /^(Quick save|Save item|Save)$/ })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: /^(Quick save|Save item|Save)$/ }));
  await waitFor(() => expect(create).toHaveBeenCalled());
  expect(create.mock.calls[0][0]).toMatchObject({
    wantToTry: true,
    tried: false,
    decision: null,
    memory: null,
  });
});

test('planned item review saves a call and leaves the plan without touching rank, note or visits', async () => {
  const update = vi
    .spyOn(api, 'updateItem')
    .mockResolvedValue({ item: { ...item, decision: 'meh', wantToTry: false } });
  const experience = vi.spyOn(api, 'createExperience');
  vi.spyOn(api, 'item').mockResolvedValue({ item });
  const { client } = setup(<TryReview target={{ kind: 'item', id: item.id }} />);
  client.setQueryData(['items', list.id], { items: [item] });
  fireEvent.click(screen.getByRole('button', { name: 'I tried it' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Meh' }));
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Back without saving' }));
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'I tried it' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Meh' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Meh' }));
  fireEvent.click(screen.getByRole('button', { name: 'Mark as tried' }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith(item.id, { decision: 'meh', wantToTry: false, tried: true }),
  );
  await waitFor(() =>
    expect(client.getQueryData<{ items: Item[] }>(['items', list.id])?.items[0]).toMatchObject({
      note: 'Keep this note',
      wantToTry: false,
      decision: 'meh',
    }),
  );
  expect(list.rankedIds).toEqual([item.id]);
  expect(experience).not.toHaveBeenCalled();
});

test('marking a plan tried without a new call preserves its existing opinion and adds no visit', async () => {
  const saved = { ...item, decision: 'favorite' as const };
  const update = vi.spyOn(api, 'updateItem').mockResolvedValue({ item: { ...saved, wantToTry: false } });
  const experience = vi.spyOn(api, 'createExperience');
  vi.spyOn(api, 'item').mockResolvedValue({ item: saved });
  setup(<TryReview target={{ kind: 'item', id: saved.id }} />);
  fireEvent.click(screen.getByRole('button', { name: 'I tried it' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mark as tried' }));
  await waitFor(() => expect(update).toHaveBeenCalledWith(saved.id, { wantToTry: false, tried: true }));
  expect(experience).not.toHaveBeenCalled();
});

test('an Unfiled plan keeps its full content and revision when reviewed, and the same call can retry', async () => {
  const entry = {
    ...inboxPayload.parse({
      title: 'Future book',
      note: 'My note',
      type: 'Book',
      wantToTry: true,
      context: { location: 'Home' },
    }),
    id: item.id,
    revision: 7,
    createdAt: 1,
    updatedAt: 1,
  };
  const update = vi
    .spyOn(api, 'updateInbox')
    .mockRejectedValueOnce(new Error('Connection lost'))
    .mockResolvedValue({ entry: { ...entry, wantToTry: false, decision: 'favorite' } });
  vi.spyOn(api, 'inboxEntry').mockResolvedValue({ entry: entry });
  setup(<TryReview target={{ kind: 'inbox', id: entry.id }} />);
  fireEvent.click(screen.getByRole('button', { name: 'I tried it' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Favorite' }));
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Mark as tried' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
  expect(update.mock.calls[0]).toEqual(update.mock.calls[1]);
  expect(update).toHaveBeenLastCalledWith(
    entry.id,
    expect.objectContaining({
      note: 'My note',
      context: expect.objectContaining({ location: 'Home' }),
      wantToTry: false,
      decision: 'favorite',
    }),
    7,
  );
});

test('collection views distinguish plans, actual opinions or experiences, and name-only saves', () => {
  const items = [
    item,
    { ...item, id: 'rated', title: 'Rated tea', wantToTry: false, decision: 'meh' as const },
    { ...item, id: 'name-only', title: 'Just a name', wantToTry: false },
  ];
  setup(
    <CollectionView
      list={list}
      items={items}
      focusCapture={false}
      readerItemId={null}
      onReadItem={() => {}}
      onOpenDetails={() => {}}
      onAddNote={() => {}}
      onLogRevisit={() => {}}
    />,
  );
  const views = screen.getByRole('group', { name: 'Collection views' });
  fireEvent.click(within(views).getByRole('button', { name: /^Want to try/ }));
  expect(document.querySelectorAll('.collection-index-row')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Waiting coffee Want to try' })).toBeInTheDocument();
  fireEvent.click(within(views).getByRole('button', { name: /^Tried/ }));
  expect(document.querySelectorAll('.collection-index-row')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Rated tea' })).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Browse collection' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
  expect(screen.getByRole('combobox', { name: 'Browse collection' })).toBeInTheDocument();
});

test('reminders rotate through old favorites, plans and recent experiences', async () => {
  const records = archive();
  const read = reader(records);
  const favorite = await loadHomeReminder(read, '2026-11-11', 0, null, false);
  expect(favorite?.record.id).toBe('old-favorite');
  const wanted = await loadHomeReminder(read, '2026-11-11', 0, favorite, false);
  expect(wanted?.kind).toBe('want');
  const recent = await loadHomeReminder(read, '2026-11-11', 0, wanted, false);
  expect(recent?.record.id).toBe('recent');
  expect((await loadHomeReminder(read, '2026-11-11', 0, null, false, 0.5))?.kind).toBe('want');
});

test('refresh keeps the same reminder when counts and order change and updates its saved text', async () => {
  const records = archive();
  const read = reader(records);
  const first = await loadHomeReminder(read, '2026-11-11', 0, null, false);
  records.unshift({ ...base, id: 'another-favorite', title: 'Another favorite' });
  records.find((record) => record.id === 'old-favorite')!.title = 'Updated saved title';
  read.mockClear();
  const next = await loadHomeReminder(read, '2026-11-11', 0.99, first, true);
  expect(next?.record).toMatchObject({ id: 'old-favorite', title: 'Updated saved title' });
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0][0].id).toBe('old-favorite');
});

test('a plan that was tried stops being a plan reminder on refresh', async () => {
  const records = archive();
  const read = reader(records);
  const planned = await loadHomeReminder(read, '2026-11-11', 0, null, false, 0.5);
  records.find((record) => record.id === 'waiting')!.wantToTry = false;
  const next = await loadHomeReminder(read, '2026-11-11', 0, planned, true);
  expect(next?.kind).toBe('experience');
});

test('older favorite pages remain reachable and failures in one source allow healthy sources', async () => {
  const records = Array.from({ length: 55 }, (_, index) => ({ ...base, id: `favorite-${index}` }));
  const read = reader(records);
  expect((await loadHomeReminder(read, '2026-11-11', 0.99, null, false))?.record.id).toBe('favorite-54');
  expect(read.mock.calls.some(([filter]) => filter.offset === 54)).toBe(true);
  const healthy = reader(archive());
  const partial = async (filter: MemoryFilter) => {
    if (filter.want === '1') throw new Error('Plans unavailable');
    return healthy(filter);
  };
  expect((await loadHomeReminder(partial, '2026-11-11', 0, null, false))?.kind).toBe('favorite');
  await expect(
    loadHomeReminder(
      async () => {
        throw new Error('Unavailable');
      },
      '2026-11-11',
      0,
      null,
      false,
    ),
  ).rejects.toThrow('Reminders couldn’t load');
});

test('recent favorites remain usable in a sparse archive without being described as old', async () => {
  const result = await loadHomeReminder(
    reader([{ ...base, date: '2026-11-10' }]),
    '2026-11-11',
    0,
    null,
    false,
  );
  expect(result?.kind).toBe('favorite');
  expect(result?.filter.to).toBe('');
});

test('a lone reminder offers another memory only when a different one becomes available', async () => {
  const records = [base];
  vi.spyOn(api, 'memories').mockImplementation(reader(records));
  const { client } = setup(<HomeReminders />);
  const title = await screen.findByRole('link', { name: 'Old favorite' });
  expect(title).toHaveAttribute('href', '/?record=old-favorite&kind=item&list=' + list.id);
  expect(screen.getByText(/Saved Jan 1, 2025/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Show another' })).toBeNull();
  records.push(archive()[1]);
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['patterns'] });
  });
  expect(await screen.findByRole('button', { name: 'Show another' })).toBeVisible();
  expect(title).toHaveTextContent('Old favorite');
});

test('a changed recent list updates shuffle availability without replacing a still eligible reminder', async () => {
  const records = archive();
  const first = await loadHomeReminder(reader(records), '2026-11-11', 0, null, false, 0, ['recent']);
  expect(first).toMatchObject({ hasAnother: true, record: { id: base.id } });
  const only = await loadHomeReminder(reader([base]), '2026-11-11', 0, first, true, 0, [base.id]);
  expect(only).toMatchObject({ hasAnother: false, record: { id: base.id } });
  const refreshed = await loadHomeReminder(reader(records), '2026-11-11', 0, only, true, 1, ['waiting']);
  expect(refreshed).toMatchObject({ hasAnother: true, record: { id: base.id } });
});

test('an Unfiled reminder opens the dated row over Home and leaves the search intact', async () => {
  const entry = {
    ...inboxPayload.parse({ title: 'Back window', note: 'Outside table', decision: 'favorite' }),
    id: crypto.randomUUID(),
    revision: 1,
    createdAt: 1,
    updatedAt: 2,
    visits: [
      {
        id: crypto.randomUUID(),
        createdAt: 2,
        happenedOn: today(),
        note: 'Late afternoon shade',
        context: { reaction: 'meh' as const, version: '', order: '', location: '' },
        photo: null,
      },
    ],
  };
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists: [],
    recent: [],
    ranked: [],
    favorites: [],
    notAgain: [],
    lastTimes: [],
  });
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [entry] });
  vi.spyOn(api, 'inboxEntry').mockResolvedValue({ entry });
  vi.spyOn(api, 'memories').mockImplementation(
    reader([
      {
        ...base,
        listId: null,
        listName: 'Unfiled',
        id: entry.visits[0].id,
        itemId: entry.id,
        title: entry.title,
        note: entry.visits[0].note,
        kind: 'unfiled-visit',
        date: today(),
        reaction: 'meh',
      },
    ]),
  );
  setup(<ArchivePage />);
  const reminder = await screen.findByRole('region', { name: 'Your reminders' });
  const link = within(reminder).getByRole('link', { name: entry.title });
  expect(link).toHaveAttribute('href', '/?record=' + entry.id + '&kind=inbox&visit=' + entry.visits[0].id);
  expect(reminder).toHaveTextContent('Meh this time');
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'table' } });
  fireEvent.click(link);
  const dialog = await screen.findByRole('dialog', { name: entry.title });
  expect(dialog.querySelector('.unfiled-moment[open]')).toHaveTextContent('Late afternoon shade');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close details' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(search).toHaveValue('table');
  await waitFor(() => expect(link).toHaveFocus());
});

test('Home rotates its reminder explicitly and keeps a refreshed selection steady', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const records = archive().map((record) =>
    record.kind === 'visit' ? { ...record, date: today() } : record,
  );
  vi.spyOn(api, 'memories').mockImplementation(reader(records));
  const { client } = setup(<HomeReminders />);
  await screen.findByRole('link', { name: 'Old favorite' });
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['patterns'] });
  });
  expect(screen.getByRole('link', { name: 'Old favorite' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show another' }));
  await screen.findByRole('link', { name: 'Still to try' });
  expect(screen.getByRole('button', { name: 'I tried it' })).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Show another' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Show another' }));
  await screen.findByRole('link', { name: 'A recent visit' });
});

test('recent entries use the right kind of experience and never borrow a missing note', async () => {
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists: [list],
    recent: [
      {
        id: 'reading',
        listId: list.id,
        listName: 'Favorites',
        kind: 'collection',
        recordKind: 'log',
        itemId: item.id,
        title: 'Short stories',
        type: 'Book',
        decision: 'meh',
        happenedOn: '2026-10-01',
        recordedAt: 12,
        visitCount: 2,
        detail: 'Audiobook · On the train',
        amount: null,
        unit: '',
        sets: null,
        reps: null,
      },
    ],
    ranked: [],
    favorites: [],
    notAgain: [],
    lastTimes: [],
  });
  const entry = {
    ...inboxPayload.parse({
      title: 'Sunday matinee',
      type: 'Film',
      note: 'The original note',
      memory: { happenedOn: '2026-09-01' },
    }),
    id: crypto.randomUUID(),
    revision: 1,
    createdAt: 1,
    updatedAt: 2,
    visits: [
      {
        id: crypto.randomUUID(),
        createdAt: 2,
        happenedOn: '2026-10-01',
        note: '',
        context: { reaction: null, version: '35 mm', order: '', location: 'Paris' },
        photo: null,
      },
    ],
  };
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [entry] });
  vi.spyOn(api, 'memories').mockImplementation(reader([]));
  setup(<ArchivePage />);
  const book = await screen.findByRole('link', { name: /Short stories/ });
  expect(book).toHaveTextContent('2 readings');
  expect(book).toHaveTextContent('Audiobook · On the train');
  expect(book).toHaveTextContent('This reading');
  const film = await screen.findByRole('link', { name: /Sunday matinee/ });
  expect(film).toHaveTextContent('2 viewings');
  expect(film).toHaveTextContent('35 mm · Paris');
  expect(film).not.toHaveTextContent('The original note');
});

test('Home never gives an unrated visit the overall Favorite', async () => {
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists: [list],
    recent: [],
    ranked: [],
    favorites: [],
    notAgain: [],
    lastTimes: [],
  });
  const entry = {
    ...inboxPayload.parse({
      title: 'Solo lunch',
      decision: 'favorite',
      memory: { happenedOn: '2025-02-20' },
    }),
    id: crypto.randomUUID(),
    createdAt: 1,
    updatedAt: 2,
    revision: 0,
  };
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [entry] });
  vi.spyOn(api, 'memories').mockImplementation(reader([]));
  setup(<ArchivePage />);
  const link = await screen.findByRole('link', { name: /Solo lunch/ });
  expect(within(link).queryByRole('img', { name: /Favorite/ })).toBeNull();
  expect(link).not.toHaveTextContent('Favorite');
  expect(link).toHaveAttribute('href', '/?record=' + entry.id + '&kind=inbox&visit=' + entry.id);
});

test('Home keeps the extra memory and insight material optional', async () => {
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists: [list],
    recent: [],
    ranked: [],
    favorites: [],
    notAgain: [],
    lastTimes: [],
  });
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [] });
  vi.spyOn(api, 'memories').mockImplementation(reader([]));
  const preferences = vi
    .spyOn(api, 'preferences')
    .mockResolvedValue({ groups: [], returns: [], rediscover: [] });
  setup(<ArchivePage />);
  await screen.findByText('More from your archive');
  expect(preferences).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('More from your archive'));
  await waitFor(() => expect(preferences).toHaveBeenCalled());
  expect(await screen.findByRole('region', { name: 'Memory shelf' })).toBeInTheDocument();
});

test('Home keeps collection covers, choice links and search usable without a reminder', async () => {
  const lists = ['Sunday drives', 'Movies', 'Places', 'Books', 'Games'].map((name, index) => ({
    ...list,
    id: 'collection-' + index,
    name,
    hasCoverPhoto: index === 1,
    coverRevision: 7,
  }));
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists,
    recent: [],
    ranked: [],
    favorites: [],
    notAgain: [],
    lastTimes: [],
  });
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [] });
  vi.spyOn(api, 'memories').mockImplementation(reader([]));
  setup(<ArchivePage />);
  const shelf = within(await screen.findByRole('region', { name: 'Collections' }));
  expect(shelf.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/lists');
  const folders = within(shelf.getByRole('list')).getAllByRole('link');
  expect(folders.map((folder) => folder.getAttribute('href'))).toEqual(
    lists.slice(0, 4).map((entry) => '/lists/' + entry.id),
  );
  expect(folders[0].querySelector('img')).toBeNull();
  expect(folders[1].querySelector('img')).toHaveAttribute('src', '/api/lists/collection-1/cover?v=7');
  expect(folders[2].querySelector('img')).toHaveAttribute('src', '/art/starter-covers/places-v2.svg');
  const shortcuts = within(screen.getByRole('navigation', { name: 'Browse saved choices' }));
  expect(shortcuts.getByRole('link', { name: 'Pick for me' })).toHaveAttribute('href', '/choose');
  expect(shortcuts.getByRole('link', { name: 'Want to try' })).toHaveAttribute('href', '/choose?view=want');
  expect(shortcuts.getByRole('link', { name: 'Favorites' })).toHaveAttribute('href', '/search?call=favorite');
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'coffee' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear home search' }));
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
});

test('Home waits for Unfiled before inviting a first save and lets a failed read retry', async () => {
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists: [],
    recent: [],
    favorites: [],
    notAgain: [],
    ranked: [],
    lastTimes: [],
  });
  let fail!: (error: Error) => void;
  const firstRead = new Promise<Awaited<ReturnType<typeof api.inbox>>>((_, reject) => {
    fail = reject;
  });
  vi.spyOn(api, 'inbox').mockReturnValueOnce(firstRead).mockResolvedValue({ entries: [] });
  setup(<ArchivePage />);
  await screen.findByText('Loading recent entries…');
  expect(screen.queryByText('Add your first item')).toBeNull();
  await act(async () => {
    fail(new Error('Offline'));
  });
  await screen.findByText(/Unfiled entries couldn’t load/);
  expect(screen.queryByText('Add your first item')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Add your first item')).toBeVisible();
});

function AwayFromHome() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate(-1)}>Go back</button>
      <Link to="/">Fresh Home</Link>
    </>
  );
}
test('returning to a Home visit restores a shuffled reminder, the opener and the private search draft', async () => {
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists: [list],
    recent: [],
    ranked: [],
    favorites: [],
    notAgain: [],
    lastTimes: [],
  });
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [] });
  const memories = vi.spyOn(api, 'memories').mockImplementation(reader(archive().slice(0, 2)));
  setup(
    <Routes>
      <Route path="/" element={<ArchivePage />} />
      <Route path="*" element={<AwayFromHome />} />
    </Routes>,
  );
  const reminder = () => within(screen.getByRole('region', { name: 'Your reminders' })).getByRole('link');
  const search = () => screen.getByRole('searchbox');
  const folder = () =>
    within(screen.getByRole('region', { name: 'Collections' })).getByRole('link', { name: /Drinks/ });
  const back = async () => fireEvent.click(await screen.findByRole('button', { name: 'Go back' }));
  const shuffle = () => fireEvent.click(screen.getByRole('button', { name: 'Show another' }));
  await screen.findByRole('region', { name: 'Your reminders' });
  const first = reminder().textContent;
  shuffle();
  await waitFor(() => expect(reminder().textContent).not.toBe(first));
  const current = reminder().textContent;
  const requests = memories.mock.calls.length;
  fireEvent.change(search(), { target: { value: 'quiet table' } });
  fireEvent.click(folder());
  await back();
  await waitFor(() => expect(folder()).toHaveFocus());
  expect(search()).toHaveValue('quiet table');
  expect(reminder().textContent).toBe(current);
  expect(memories).toHaveBeenCalledTimes(requests);
  shuffle();
  await waitFor(() => expect(reminder().textContent).toBe(first));
  fireEvent.click(screen.getByRole('button', { name: 'Search saved entries' }));
  await back();
  await waitFor(() => expect(search()).toHaveFocus());
  expect(search()).toHaveValue('quiet table');
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('quiet table');
  fireEvent.click(folder());
  fireEvent.click(await screen.findByRole('link', { name: 'Fresh Home' }));
  expect(await screen.findByRole('searchbox')).toHaveValue('');
  expect(folder()).not.toHaveFocus();
});

test('Home prefers a distinct reminder but keeps a lone recent save eligible', async () => {
  const records = archive();
  const draw = (values: MemoryRecord[]) =>
    loadHomeReminder(reader(values), '2026-11-11', 0, null, false, 0, ['old-favorite']);
  expect((await draw(records))?.record.id).toBe('waiting');
  expect((await draw([base, { ...base, id: 'another', itemId: 'another' }]))?.record.id).toBe('another');
  expect((await draw([base]))?.record.id).toBe(base.id);
});

test('plan review keeps the original, the quick call and a retriable dated draft independent', async () => {
  vi.spyOn(api, 'item').mockResolvedValue({ item });
  const quick = vi.spyOn(api, 'updateItem');
  const visit = vi.spyOn(api, 'createExperience').mockRejectedValue(new Error('Connection lost'));
  setup(<TryReview target={{ kind: 'item', id: item.id }} />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('I tried it');
  await screen.findByRole('button', { name: 'Just tried', pressed: true });
  click('Meh');
  click('Add an entry');
  expect(screen.getByRole('button', { name: 'Meh', pressed: false })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2025-02-18' } });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Much better hot' } });
  click('Favorite');
  const also = screen.getByRole('checkbox', { name: 'Also use as my overall call' });
  expect(also).not.toBeChecked();
  fireEvent.click(also);
  click('Not again');
  expect(also).not.toBeChecked();
  click('Just tried');
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByRole('button', { name: 'Meh', pressed: true })).toBeVisible();
  click('Add an entry');
  expect(screen.getByRole('textbox')).toHaveValue('Much better hot');
  expect(screen.getByText(item.note)).toBeVisible();
  click('Save entry');
  await screen.findByRole('alert');
  click('Retry save');
  await waitFor(() => expect(visit).toHaveBeenCalledTimes(2));
  expect(visit.mock.calls[0]).toEqual(visit.mock.calls[1]);
  expect(visit.mock.calls[0]).toMatchObject([
    item.listId,
    {
      itemId: item.id,
      happenedOn: '2025-02-18',
      note: 'Much better hot',
      context: { reaction: 'would_not_again' },
      plan: { useAsOverall: false, expectedUpdatedAt: item.updatedAt },
    },
    expect.any(String),
  ]);
  expect(quick).not.toHaveBeenCalled();
});

test('a visit photo previews locally, can be removed and saves with the explicit overall call', async () => {
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:local-visit';
      static revokeObjectURL = revoke;
    },
  );
  vi.spyOn(api, 'item').mockResolvedValue({ item });
  const visit = vi.spyOn(api, 'createExperience').mockRejectedValue(new Error('Retry later'));
  setup(<TryReview target={{ kind: 'item', id: item.id }} />);
  fireEvent.click(screen.getByRole('button', { name: 'I tried it' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add an entry' }));
  fireEvent.click(screen.getByRole('button', { name: 'Favorite' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Also use as my overall call' }));
  const encoded =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS3sAAAAASUVORK5CYII=';
  const buffer = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  const file = new File([buffer], 'visit.png', { type: 'image/png' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => buffer.buffer });
  const attach = () =>
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
  attach();
  const remove = screen.getByRole('button', { name: 'Remove entry photo' });
  expect(remove.querySelector('img')).toHaveAttribute('src', 'blob:local-visit');
  fireEvent.click(remove);
  expect(revoke).toHaveBeenCalledWith('blob:local-visit');
  expect(visit).not.toHaveBeenCalled();
  attach();
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }));
  await screen.findByRole('alert');
  expect(visit.mock.calls[0]?.[1]).toMatchObject({
    plan: { photo: encoded, useAsOverall: true },
    context: { reaction: 'favorite' },
  });
});

test('a book in Unfiled saves a separate dated reading and an optional format', async () => {
  const entry = {
    ...inboxPayload.parse({ title: 'The Summer Book', type: 'Book', note: 'For the train', wantToTry: true }),
    id: item.id,
    revision: 2,
    createdAt: 1,
    updatedAt: 1,
  };
  vi.spyOn(api, 'inboxEntry').mockResolvedValue({ entry });
  const save = vi.spyOn(api, 'createInboxVisit').mockResolvedValue({ entry: { ...entry, wantToTry: false } });
  setup(<TryReview target={{ kind: 'inbox', id: entry.id }} listName="Unfiled" />);
  fireEvent.click(screen.getByRole('button', { name: 'I tried it' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add a reading' }));
  fireEvent.click(screen.getByText('Format'));
  fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'Paperback' } });
  fireEvent.change(screen.getByLabelText(/New note/), { target: { value: 'Loved the ending' } });
  fireEvent.click(screen.getByRole('button', { name: 'Favorite' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save reading' }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      entry.id,
      expect.objectContaining({
        expectedRevision: 2,
        context: expect.objectContaining({ version: 'Paperback', reaction: 'favorite' }),
        note: 'Loved the ending',
        useAsOverall: false,
      }),
      expect.any(String),
    ),
  );
});

test('Home puts a visit from a year ago first, then rotates to another memory', async () => {
  const read = reader([
    ...archive(),
    { ...base, id: 'last-year', kind: 'visit', date: '2025-11-11', note: 'House cortado' },
  ]);
  const first = await loadHomeReminder(read, '2026-11-11', 0, null, false);
  expect(first).toMatchObject({ kind: 'anniversary', record: { id: 'last-year', note: 'House cortado' } });
  expect((await loadHomeReminder(read, '2026-11-11', 0, first, false))?.kind).toBe('favorite');
  expect((await loadHomeReminder(read, '2028-02-29', 0, null, false))?.kind).not.toBe('anniversary');
});

test('the optional shelf keeps a drawn memory open through its reader and month link', async () => {
  vi.spyOn(api, 'overview').mockResolvedValue({
    lists: [list],
    recent: [],
    ranked: [],
    favorites: [],
    notAgain: [],
    lastTimes: [],
  });
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [] });
  vi.spyOn(api, 'preferences').mockResolvedValue({ groups: [], returns: [], rediscover: [] });
  const monthly = {
    ...base,
    kind: 'visit' as const,
    title: 'A rainy morning',
    date: new Date().toISOString().slice(0, 10),
  };
  const book = { ...base, id: item.id, itemId: item.id, title: item.title };
  const apiRead = reader([book]);
  vi.spyOn(api, 'memories').mockImplementation(async (filter) =>
    filter.from ? { records: [monthly], total: 1, nextOffset: null } : apiRead(filter),
  );
  vi.spyOn(api, 'list').mockResolvedValue({ list });
  vi.mocked(api.items).mockResolvedValue({ items: [item] });
  vi.spyOn(api, 'logs').mockResolvedValue({ logs: [] });
  setup(
    <Routes>
      <Route path="/" element={<ArchivePage />} />
      <Route path="*" element={<AwayFromHome />} />
    </Routes>,
  );
  const more = await screen.findByText('More from your archive');
  fireEvent.click(more);
  const shelf = () => within(screen.getByRole('region', { name: 'Memory shelf' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Pull a memory' }));
  await shelf().findByRole('heading', { name: item.title });
  const source = shelf().getByRole('link', { name: /Open memory/ });
  source.focus();
  fireEvent.click(source);
  const readerDialog = await screen.findByRole('dialog', { name: item.title });
  expect(within(readerDialog).queryByRole('textbox')).toBeNull();
  fireEvent.click(within(readerDialog).getByRole('button', { name: 'Close details' }));
  await waitFor(() => expect(source).toHaveFocus());
  fireEvent.click(shelf().getByRole('link', { name: /Open this month/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Go back' }));
  const month = await screen.findByRole('link', { name: /Open this month/ });
  expect(month).toHaveFocus();
  expect(shelf().getByRole('heading', { name: item.title })).toBeVisible();
  expect(shelf().getByRole('button', { name: 'Another memory' })).toBeVisible();
  fireEvent.click(month);
  fireEvent.click(await screen.findByRole('link', { name: 'Fresh Home' }));
  expect((await screen.findByText('More from your archive')).closest('details')).not.toHaveAttribute('open');
});
