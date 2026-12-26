import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ReactNode } from 'react';
import { api } from '../src/api';
import { RecordDetails } from '../src/components/RecordDetails';
import { QuickEntry } from '../src/components/QuickEntry';
import { CollectionView } from '../src/components/CollectionView';
import { AppShell } from '../src/components/AppShell';
import { InboxPage } from '../src/pages/InboxPage';
import { announceSavedEntry, showMessage } from '../src/shared/feedback';
import { inboxPayload } from '../src/shared/inbox';
import type { Item, ListDetail } from '../src/shared/models';

const user = {
  id: 'cleanup-account',
  email: 'review@example.test',
  displayName: 'Review',
  emailVerified: true,
};
const list: ListDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Drinks',
  kind: 'collection',
  description: '',
  artwork: null,
  itemCount: 3,
  logCount: 1,
  rankedCount: 1,
  favoriteCount: 1,
  hasCoverPhoto: false,
  rankedIds: ['coffee'],
  rankRevision: 1,
  updatedAt: 1,
};
const coffee: Item = {
  id: 'coffee',
  listId: list.id,
  title: 'Coffee',
  type: '',
  note: '',
  decision: 'favorite',
  startedOn: null,
  endedOn: null,
  hasPhoto: false,
  createdAt: 1,
  updatedAt: 1,
  logCount: 0,
  lastLoggedOn: null,
};
const methods = {
  showModal: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal'),
  close: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close'),
};
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(api, 'items').mockResolvedValue({ items: [] });
  vi.spyOn(api, 'lists').mockResolvedValue({ lists: [list] });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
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
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const [name, descriptor] of Object.entries(methods)) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});
function setup(children: ReactNode, path = '/') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  client.setQueryData(['me'], { user });
  client.setQueryData(['workspace', list.id], { workspace: { rankings: [], views: [] }, revision: 0 });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

test('a link to the initial Unfiled visit opens the dated row even beyond the first 50', async () => {
  const edit = vi.fn();
  const entry = {
    ...inboxPayload.parse({
      title: 'The window seat',
      decision: 'favorite',
      memory: { happenedOn: '2024-01-25', reaction: 'meh' },
      note: 'First impression',
    }),
    id: crypto.randomUUID(),
    createdAt: 1,
    updatedAt: 2,
    revision: 51,
    visits: Array.from({ length: 51 }, (_, i) => ({
      id: crypto.randomUUID(),
      createdAt: i + 2,
      happenedOn: i === 0 ? '2024-01-01' : '2024-02-01',
      note: 'Later note ' + i,
      photo: null,
      context: { location: '', version: '', order: '', reaction: null },
    })),
  };
  setup(
    <RecordDetails
      record={{ kind: 'inbox', entry }}
      focusedVisit={entry.id}
      listName="Unfiled"
      onClose={vi.fn()}
      onEdit={edit}
    />,
  );
  const reader = screen.getByRole('dialog', { name: entry.title });
  expect(within(reader).getByRole('heading', { name: 'Experiences 52' })).toBeVisible();
  const first = reader.querySelector('time[datetime="2024-01-25"]')!.closest('summary')!;
  await waitFor(() => expect(first).toHaveFocus());
  expect(first.closest('details')).toHaveAttribute('open');
  expect(first.closest('details')).toHaveTextContent('First impression');
  expect(within(reader).getByRole('complementary', { name: 'Your saved call' })).not.toHaveTextContent(
    'First impression',
  );
  expect(within(first.closest('details')!).queryByText('Visit details')).toBeNull();
  expect(first).toHaveTextContent('Original entry');
  expect(reader.querySelector('time')).toHaveAttribute('datetime', '2024-02-01');
  fireEvent.click(within(reader).getByRole('button', { name: 'Show more experiences' }));
  expect(reader.querySelector('time[datetime="2024-01-01"]')).toBeVisible();
  expect(entry.visits[0].happenedOn).toBe('2024-01-01');
  fireEvent.click(within(first.closest('li')!).getByRole('button', { name: /Edit original/ }));
  expect(edit).toHaveBeenCalledTimes(1);
});

test('compact capture saves visible opinions and retains entered details when collapsed', async () => {
  const create = vi.spyOn(api, 'createInbox').mockImplementation(async (entry) => ({
    entry: { ...entry, id: '22222222-2222-4222-8222-222222222222', revision: 0, createdAt: 1, updatedAt: 1 },
  }));
  setup(<QuickEntry lists={[list]} initialListId="inbox" onClose={() => {}} onSaved={() => {}} />);
  expect(screen.getByRole('group', { name: 'Overall call' })).toBeVisible();
  expect(screen.getByLabelText('Type')).not.toBeVisible();
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Future tea' } });
  fireEvent.click(screen.getByRole('button', { name: 'Favorite' }));
  fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Light and fruity' } });
  fireEvent.click(screen.getByRole('button', { name: 'More details' }));
  fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'Green tea' } });
  fireEvent.click(screen.getByRole('button', { name: 'Fewer details' }));
  expect(screen.getByLabelText('Type')).not.toBeVisible();
  expect(screen.getByRole('group', { name: 'Overall call' })).toBeVisible();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Future tea',
        type: 'Green tea',
        note: 'Light and fruity',
        decision: 'favorite',
        wantToTry: false,
        memory: null,
      }),
      expect.any(String),
    ),
  );
});

test('filter counts follow the view and search, with one clear-all action', () => {
  const items: Item[] = [
    coffee,
    { ...coffee, id: 'future', title: 'Future tea', decision: null, wantToTry: true },
    { ...coffee, id: 'tried', title: 'Tried tea', decision: 'meh', logCount: 1 },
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
  const calls = screen.getByRole('group', { name: 'Filter by personal call' });
  fireEvent.click(within(views).getByRole('button', { name: /^Want to try/ }));
  expect(within(calls).getByRole('button', { name: 'All calls 1' })).toBeInTheDocument();
  expect(within(calls).getByRole('button', { name: 'Favorite 0' })).toBeInTheDocument();
  expect(within(calls).getByRole('button', { name: 'No call 1' })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Search Drinks' }), { target: { value: 'Coffee' } });
  expect(within(calls).getByRole('button', { name: 'All calls 0' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Active filters' })).toHaveTextContent(
    '0 results · Search: Coffee · Want to try',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  expect(within(calls).getByRole('button', { name: 'All calls 3' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Coffee' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Active filters' })).not.toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: 'Item preview' })).toHaveTextContent('Select an item');
});

test('older saved Favorites views use the one visible call filter', async () => {
  const { client } = setup(
    <CollectionView
      list={list}
      items={[coffee, { ...coffee, id: 'tea', title: 'Tea', decision: null }]}
      focusCapture={false}
      readerItemId={null}
      onReadItem={() => {}}
      onOpenDetails={() => {}}
      onAddNote={() => {}}
      onLogRevisit={() => {}}
    />,
  );
  act(() =>
    client.setQueryData(['workspace', list.id], {
      workspace: {
        rankings: [],
        views: [
          {
            id: 'old-view',
            name: 'Old favorites',
            filters: {
              label: '',
              stamp: '',
              browse: 'kept',
              search: '',
              type: 'all',
              brand: '',
              rankFilter: 'all',
              decisionFilter: 'all',
              sort: 'rank',
              addedSince: '',
              addedBefore: '',
              visits: 'all',
            },
          },
        ],
      },
      revision: 0,
    }),
  );
  fireEvent.click(screen.getByLabelText('Entry options'));
  fireEvent.click(await screen.findByText('Saved views · 1'));
  fireEvent.click(screen.getByRole('button', { name: 'Old favorites' }));
  const calls = screen.getByRole('group', { name: 'Filter by personal call' });
  await waitFor(() =>
    expect(within(calls).getByRole('button', { name: 'Favorite 1' })).toHaveAttribute('aria-pressed', 'true'),
  );
  expect(screen.getByRole('button', { name: 'Coffee' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tea' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Favorites/ })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Active filters' })).toHaveTextContent('1 result · Favorite');
});

function RouteProbe() {
  return <output data-testid="route">{useLocation().search}</output>;
}
test('closing Unfiled readers clears their route and never reopens a stale selection', async () => {
  const entry = {
    ...inboxPayload.parse({ title: 'Earlier find' }),
    id: '22222222-2222-4222-8222-222222222222',
    revision: 0,
    createdAt: 1,
    updatedAt: 1,
  };
  vi.spyOn(api, 'inbox').mockResolvedValue({ entries: [entry] });
  const { client } = setup(
    <>
      <InboxPage />
      <RouteProbe />
    </>,
    '/inbox',
  );
  await screen.findByText(entry.title);
  for (const method of ['escape', 'button', 'backdrop']) {
    fireEvent.click(screen.getByRole('button', { name: /^View Earlier find/ }));
    const reader = await screen.findByRole('dialog', { name: 'Earlier find' });
    expect(screen.getByTestId('route')).toHaveTextContent(`focus=${entry.id}`);
    if (method === 'escape') fireEvent.keyDown(reader, { key: 'Escape' });
    else if (method === 'button')
      fireEvent.click(within(reader).getByRole('button', { name: 'Close details' }));
    else fireEvent.click(reader);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByTestId('route')).toBeEmptyDOMElement();
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['inbox'] });
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }
});

test('shared messages replace saved feedback and keep keyboard focus pauses separate from hover', async () => {
  vi.useFakeTimers();
  setup(
    <AppShell user={user} authOrigin="https://accounts.example.test">
      <main>
        <h1>Drinks</h1>
      </main>
    </AppShell>,
  );
  act(() => announceSavedEntry({ id: coffee.id, listId: list.id, title: coffee.title, kind: 'item' }));
  const saved = screen.getByRole('status');
  expect(within(saved).getByRole('link', { name: 'Open' })).toBeInTheDocument();
  fireEvent.mouseEnter(saved);
  fireEvent.focus(within(saved).getByRole('button', { name: 'Undo' }));
  fireEvent.mouseLeave(saved);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(7000);
  });
  expect(saved).toBeInTheDocument();
  act(() => showMessage('Ranking saved.'));
  expect(screen.getAllByRole('status')).toHaveLength(1);
  expect(screen.getByRole('status')).toHaveTextContent('Ranking saved.');
  expect(screen.queryByRole('link', { name: 'Open' })).not.toBeInTheDocument();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(6100);
  });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

function HomeReturn() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Close saved entry</button>;
}

test('opening a saved Home entry gives the reader time before Undo expires', async () => {
  vi.useFakeTimers();
  setup(
    <AppShell user={user} authOrigin="https://accounts.example.test">
      <main>
        <HomeReturn />
      </main>
    </AppShell>,
  );
  act(() => announceSavedEntry({ id: coffee.id, listId: list.id, title: coffee.title, kind: 'item' }));
  const banner = screen.getByRole('status');
  const open = within(banner).getByRole('link', { name: 'Open' });
  fireEvent.click(open);
  // Opening the dialog moves focus away from the notice.
  act(() => screen.getByRole('button', { name: 'Close saved entry' }).focus());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(12000);
  });
  expect(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close saved entry' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(6100);
  });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('Undo removes a collection save message and its recovery controls', async () => {
  const remove = vi.spyOn(api, 'deleteItem').mockResolvedValue(undefined);
  setup(
    <AppShell user={user} authOrigin="https://accounts.example.test">
      <main>
        <h1>Drinks</h1>
      </main>
    </AppShell>,
  );
  act(() =>
    announceSavedEntry(
      { id: coffee.id, listId: list.id, title: coffee.title, kind: 'item' },
      'Coffee added to Drinks.',
    ),
  );
  fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith(coffee.id));
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
});

test('the collection reader keeps the rank outside the opinion and discards an unsaved call', async () => {
  const update = vi.spyOn(api, 'updateItem');
  const edit = vi.fn();
  const revisit = vi.spyOn(api, 'item');
  const item = { ...coffee, type: 'Cold brew', note: 'A little sweet.' };
  revisit.mockResolvedValue({ item });
  setup(
    <RecordDetails
      record={{ kind: 'item', item, logs: [], rank: 2 }}
      listName={list.name}
      fromCollection
      onClose={vi.fn()}
      onEdit={edit}
    />,
  );
  const reader = screen.getByRole('dialog', { name: item.title });
  const opinion = within(reader).getByRole('complementary', { name: 'Your saved call' });
  expect(within(reader).getByText('Drinks · Cold brew')).toBeVisible();
  expect(within(reader).getByText('Ranked #02 in Drinks')).toBeVisible();
  expect(opinion).not.toHaveTextContent('Ranked');
  expect(opinion).toHaveTextContent(item.note);
  fireEvent.click(within(opinion).getByRole('button', { name: 'Change opinion' }));
  fireEvent.click(within(opinion).getByRole('button', { name: 'Meh' }));
  expect(within(opinion).getByRole('button', { name: 'Save opinion' })).toBeEnabled();
  fireEvent.keyDown(reader, { key: 'Escape' });
  expect(within(opinion).getByRole('button', { name: 'Change opinion' })).toBeVisible();
  expect(opinion).toHaveTextContent('Favorite.');
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(within(reader).getByRole('button', { name: 'Edit' }));
  fireEvent.click(within(reader).getByRole('button', { name: 'Add experience' }));
  expect(edit).toHaveBeenCalledOnce();
  await waitFor(() => expect(revisit).toHaveBeenCalledWith(item.id));
});

test('clearing an opinion restores focus when the trigger mounts, even without an animation frame', async () => {
  vi.spyOn(api, 'updateItem').mockResolvedValue({ item: { ...coffee, decision: null } });
  setup(
    <RecordDetails
      record={{ kind: 'item', item: coffee, logs: [] }}
      listName={list.name}
      onClose={vi.fn()}
      onEdit={vi.fn()}
    />,
  );
  const reader = within(screen.getByRole('dialog', { name: coffee.title }));
  const trigger = () => reader.getByRole('button', { name: 'Change opinion' });
  expect(trigger()).not.toHaveFocus();
  fireEvent.click(trigger());
  fireEvent.click(reader.getByRole('button', { name: 'No opinion' }));
  // The browser's next frame is not synchronized with the mutation's React commit.
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  fireEvent.click(reader.getByRole('button', { name: 'Save opinion' }));
  expect(await reader.findByRole('button', { name: 'Change opinion' })).toHaveFocus();
});

test('a plain photo can be uncropped and a captioned original retains its full frame', async () => {
  const entry = {
    id: 'photo',
    caption: '',
    arrows: [],
    source: {
      id: 'photo',
      kind: 'item' as const,
      recordId: coffee.id,
      contentType: 'image/webp' as const,
      fingerprint: null,
      createdAt: 1,
      available: true,
    },
  };
  const gallery = {
    kind: 'items' as const,
    listId: list.id,
    recordId: coffee.id,
    revision: 1,
    coverId: entry.id,
    entries: [entry],
  };
  vi.spyOn(api, 'gallery').mockResolvedValue({ gallery });
  const { client } = setup(
    <RecordDetails
      record={{ kind: 'item', item: { ...coffee, hasPhoto: true }, logs: [] }}
      listName={list.name}
      onClose={vi.fn()}
      onEdit={vi.fn()}
    />,
  );
  const toggle = await screen.findByRole('button', { name: 'Show full photo' });
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  client.setQueryData(['photo-gallery', 'items', coffee.id], {
    gallery: { ...gallery, entries: [{ ...entry, caption: 'From the first visit' }] },
  });
  expect(await screen.findByText('From the first visit')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Show full photo' })).not.toBeInTheDocument();
});
