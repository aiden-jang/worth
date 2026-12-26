import { inboxHistory } from '../shared/inbox';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import {
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  ArrowUpRight,
  CalendarBlank,
  BookmarkSimple,
  Columns,
  Check,
  MagnifyingGlass,
  Shuffle,
  SlidersHorizontal,
  X,
} from '@phosphor-icons/react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { RecallCover } from '../components/RecallCover';
import { FilterSheet } from '../components/FilterSheet';
import { formatDate } from '../format';
import { api } from '../api';
import { usePageTitle } from '../hooks/usePageTitle';
import {
  memoryFilter,
  memoryPhotoHref,
  memorySourceHref,
  type MemoryRecord,
  type MemoryTarget,
} from '../shared/memories';
import { entryDetails } from '../shared/visit-context';
import { experienceCopy } from '../shared/experience-copy';
import { decisionLabel } from '../shared/decisions';
import type { ItemDecision, ListSummary } from '../shared/models';
import type { SavedRecordTarget } from '../shared/record-links';
import { requestAddEntry } from '../shared/quick-entry';
import { CallBadge, CallFace, Reaction } from '../components/PersonalCall';
import { CabinetEmptyState } from '../components/CabinetEmptyState';
import { ArchiveIllustration } from '../components/ArchiveIllustration';
import { SavedRecordReader } from '../components/SavedRecordReader';
import { PlanReviewDialog } from '../components/PlanReviewDialog';
import { DiscoveryArtwork, DiscoverySource } from '../components/DiscoveryArtwork';
import '../discovery.css';
import '../choose.css';

const visitDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

const views = [
  { id: 'all', label: 'All saved' },
  { id: 'want', label: 'Want to try' },
  { id: 'favorite', label: 'Favorites' },
] as const;

type ChoiceReaderState = { target: SavedRecordTarget; drawId: string | null; openerId: string };
type Draw = { id: string; scope: string; exclude: string };
type DiscoverReturn = {
  compareMode: boolean;
  selection: MemoryRecord[];
  replaceFirst: boolean;
  draw: Draw | null;
  receipt: PlanReceipt | null;
};
type PlanReceipt = {
  id: string;
  target: SavedRecordTarget;
  title: string;
  href: string;
  decision: ItemDecision | null;
  hasNote: boolean;
  visit: boolean;
  noun: string;
};

function choiceTarget(record: MemoryTarget) {
  if (record.kind === 'unfiled') return { kind: 'inbox' as const, id: record.id, listId: null };
  if (record.kind === 'saved' && record.listId)
    return { kind: 'item' as const, id: record.itemId ?? record.id, listId: record.listId };
}

function revealComparison(panel: HTMLElement | null) {
  if (!panel) return;
  panel.focus({ preventScroll: true });
  const bounds = panel.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
    panel.scrollIntoView?.({ block: 'start' });
  }
}

export function ChoosePage() {
  usePageTitle('Discover');
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = views.find(({ id }) => id === params.get('view'))?.id ?? 'all';
  const older = params.get('older') === '1' && view !== 'all';
  // Only a trip to the editor unmounts Discover. Keep this snapshot in the
  // account's query cache, not the URL, history state or device storage.
  const client = useQueryClient();
  const [resume] = useState(() => client.getQueryData<DiscoverReturn>(['discover-return', location.key]));
  const [compareMode, setComparing] = useState(resume?.compareMode ?? false);
  const [selection, setSelection] = useState<MemoryRecord[]>(resume?.selection ?? []);
  const [replaceFirst, setReplaceFirst] = useState(resume?.replaceFirst ?? false);
  const place = params.get('location')?.trim() ?? '';
  const [draft, setDraft] = useState<{ list: string; age: string; location: string } | null>(null);
  const routeQuery = params.get('q') ?? '';
  const [query, setQuery] = useState(routeQuery);
  const term = routeQuery.trim();
  const search = useRef<HTMLInputElement>(null);
  const resultSection = useRef<HTMLElement>(null);
  const comparison = useRef<HTMLElement>(null);
  const pickButton = useRef<HTMLButtonElement>(null);
  const receiptLink = useRef<HTMLAnchorElement>(null);
  const [review, setReview] = useState<MemoryRecord | null>(null);
  const [receipt, setReceipt] = useState<PlanReceipt | null>(resume?.receipt ?? null);
  const focusReceipt = useRef(false);
  useLayoutEffect(() => {
    if (!focusReceipt.current || review || !receipt) return;
    focusReceipt.current = false;
    receiptLink.current?.focus();
  }, [receipt, review]);
  const scope = JSON.stringify([view, older, place, query.trim(), params.get('list') ?? '']);
  const [draw, setDraw] = useState<Draw | null>(() =>
    resume ? resume.draw : location.state?.pickOnOpen ? { id: location.key, scope, exclude: '' } : null,
  );
  const picking = draw?.scope === scope;
  const comparing = compareMode && !picking;
  const plans = view === 'want' && !picking;
  const readerState = (location.state as { pickReader?: ChoiceReaderState } | null)?.pickReader;
  const reader = readerState?.drawId === (picking ? draw.id : null) ? readerState : undefined;
  // Keep typing synchronous. Only the URL and results wait for the search pause.
  useEffect(() => setQuery(routeQuery), [routeQuery]);
  useEffect(() => {
    // Debounced URL changes must not replace an open reader's history entry.
    if (reader || query === routeQuery) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (query) next.set('q', query);
      else next.delete('q');
      setParams(next, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [params, query, routeQuery, reader, setParams]);
  const parsed = memoryFilter.safeParse({
    mode: 'saved',
    ...(older ? { rediscover: view === 'want' ? 'plans' : 'favorites' } : {}),
    q: term,
    location: place,
    ...(view === 'all' && !term && !place && !params.get('list') ? { suggest: '1' } : {}),
    list: params.get('list') ?? '',
    call: view === 'favorite' ? 'favorite' : '',
    want: view === 'want' ? '1' : '',
  });
  const filter = parsed.success ? parsed.data : memoryFilter.parse({ mode: 'saved' });
  const lists = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  const collections = new Map(lists.data?.lists.map((list) => [list.id, list]));
  const records = useInfiniteQuery({
    queryKey: ['patterns', 'choices', filter],
    initialPageParam: 0,
    enabled: parsed.success && !picking,
    queryFn: ({ signal, pageParam }) => api.memories({ ...filter, offset: pageParam }, signal),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });
  const picks = useQuery({
    queryKey: ['patterns', 'choice-picks', view, scope, draw?.id],
    enabled: parsed.success && picking,
    queryFn: ({ signal }) =>
      api.memories(
        {
          ...filter,
          q: query.trim(),
          pick: view === 'favorite' ? 'again' : view === 'want' ? 'try' : 'all',
          exclude: draw?.exclude ?? '',
          offset: 0,
        },
        signal,
      ),
    staleTime: 'static',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const matchingEntries = parsed.success
    ? picking
      ? (picks.data?.records ?? [])
      : [
          ...new Map(
            records.data?.pages
              .flatMap((page) => page.records)
              .map((record) => [`${record.kind}:${record.id}`, record]),
          ).values(),
        ]
    : [];
  const savedPendingRefresh =
    plans && receipt && (records.isFetching || records.isRefetchError)
      ? matchingEntries.find((entry) => entry.id === receipt.id)
      : undefined;
  const entries = savedPendingRefresh
    ? matchingEntries.filter((entry) => entry !== savedPendingRefresh)
    : matchingEntries;
  const total =
    (picking ? (picks.data?.total ?? 0) : (records.data?.pages[0]?.total ?? 0)) -
    Number(!!savedPendingRefresh);
  // A comparison can span result sets. Keep each choice in selection order.
  const selected = selection.map(
    (saved) => entries.find((entry) => choiceKey(entry) === choiceKey(saved)) ?? saved,
  );
  const collectionName = filter.list === 'inbox' ? 'Unfiled' : collections.get(filter.list)?.name;
  const age = older ? view : '';
  const suggestion =
    !comparing && !picking && !query.trim() && parsed.success && records.data?.pages[0]?.suggestion;
  const applied = [
    { key: 'list', label: filter.list && (collectionName || 'Selected collection') },
    { key: 'location', label: place },
    {
      key: 'older',
      label:
        older &&
        (view === 'want'
          ? 'Plans saved at least 30 days ago.'
          : 'Favorites saved at least 90 days ago with no visits in the last 90 days.'),
    },
  ].filter(({ label }) => label);
  const filterCount = applied.length;
  const planFilters = Boolean(query || place || filter.list || older);
  const filtered = Boolean(query || place || filter.list || view !== 'all');
  const emptyArchive =
    !picking &&
    !comparing &&
    !filtered &&
    !older &&
    !term &&
    parsed.success &&
    records.isSuccess &&
    total === 0;
  const pending = picking ? picks.isPending : records.isPending;
  const failed = picking ? picks.isError : records.isError;
  useEffect(() => {
    if (picking && picks.isSuccess && !picks.isFetching)
      resultSection.current?.focus({ preventScroll: true });
  }, [picking, picks.isSuccess, picks.isFetching, picks.dataUpdatedAt]);
  const pairReady = comparing && selected.length === 2;
  const revealAfterClear = useRef(false);
  // The router restores the pre-clear scroll position when it replaces the URL.
  // Reveal the pair after that navigation, once the new results are in the DOM.
  useLayoutEffect(() => {
    if (!revealAfterClear.current) return;
    revealAfterClear.current = false;
    revealComparison(comparison.current);
  }, [location.key]);
  useLayoutEffect(() => {
    if (pairReady) revealComparison(comparison.current);
  }, [pairReady]);

  function clearComparison() {
    setSelection([]);
    setReplaceFirst(false);
  }
  function toggleCompare() {
    clearComparison();
    setComparing(!compareMode);
  }
  function pick() {
    setDraw({
      id: crypto.randomUUID(),
      scope,
      exclude: picking ? entries.map((record) => record.id).join(',') : '',
    });
  }
  function showReader(pickReader: ChoiceReaderState, replace = false) {
    void navigate(
      { pathname: location.pathname, search: location.search },
      { state: { pickReader }, replace, preventScrollReset: true },
    );
  }
  function openChoice(event: MouseEvent<HTMLAnchorElement>, target: SavedRecordTarget | undefined) {
    if (
      !target ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;

    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    showReader({ target, drawId: picking ? draw.id : null, openerId: event.currentTarget.id });
  }
  function browse() {
    setDraw(null);
    if (!compareMode || selection.length !== 2) requestAnimationFrame(() => pickButton.current?.focus());
  }
  function changeQuery(value: string) {
    setDraw(null);
    setReceipt(null);
    setQuery(value);
  }
  function update(patch: Record<string, string>) {
    setDraw(null);
    setReceipt(null);
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries({ q: query, ...patch })) {
      if (value && !(key === 'view' && value === 'all')) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  }
  function clear() {
    changeQuery('');
    revealAfterClear.current = pairReady;
    setParams(plans ? { view: 'want' } : {}, { replace: true });
    if (!pairReady) search.current?.focus();
  }
  async function showMore() {
    const shown = new Set(entries.map((record) => `${record.kind}:${record.id}`));
    const next = await records.fetchNextPage();
    if (next.isError) return;
    const first = next.data?.pages
      .at(-1)
      ?.records.find((record) => !shown.has(`${record.kind}:${record.id}`));
    if (first)
      requestAnimationFrame(() => {
        if (
          resultSection.current?.dataset.filter === JSON.stringify(filter) &&
          search.current?.value.trim() === filter.q
        )
          document.getElementById(`choice-${first.kind}-${first.id}`)?.focus();
      });
  }
  const viewsControl = (
    <div className="discovery-tabs" role="group" aria-label="Saved choices">
      {views.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={view === id}
          onClick={() => update({ view: id, older: '' })}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const reviewTarget = review && choiceTarget(review);

  return (
    <main className="discovery-page choose-page">
      <section
        ref={resultSection}
        data-filter={JSON.stringify(filter)}
        tabIndex={picking ? -1 : undefined}
        className="choice-results"
        aria-label={picking ? 'Your picks' : 'Your saved choices'}
        aria-busy={picking ? picks.isFetching : records.isFetching || term !== query.trim()}
      >
        <header className="discovery-head">
          <div>
            <h1>{picking ? 'A few to consider.' : plans ? 'Want to try' : 'Discover.'}</h1>
            {entries.length > 0 && (
              <p role="status">
                {picking ? (
                  `${entries.length} ${entries.length === 1 ? 'pick' : 'picks'} from ${total} matching ${total === 1 ? 'choice' : 'choices'}`
                ) : (
                  <>
                    {records.hasNextPage ? `Showing ${entries.length} of ${total}` : total} saved{' '}
                    {plans ? (total === 1 ? 'plan' : 'plans') : total === 1 ? 'choice' : 'choices'}
                  </>
                )}
              </p>
            )}
          </div>
          {!emptyArchive && (
            <div className="choice-pick-actions">
              {picking && (
                <button className="button choice-browse" onClick={browse}>
                  See all matches
                </button>
              )}
              <button
                ref={pickButton}
                className="button button-accent"
                onClick={pick}
                disabled={
                  !parsed.success ||
                  term !== query.trim() ||
                  (picking &&
                    (picks.isFetching || picks.isError || (picks.isSuccess && total <= entries.length)))
                }
              >
                <Shuffle size={19} aria-hidden="true" />
                {picking ? (picks.isFetching ? 'Finding picks…' : 'Show other picks') : 'Pick for me'}
              </button>
              {!picking && (comparing || (total >= 2 && term === query.trim())) && (
                <button
                  type="button"
                  className="button button-outline"
                  aria-pressed={comparing}
                  onClick={toggleCompare}
                >
                  <Columns size={18} aria-hidden="true" />
                  {comparing ? 'Done' : 'Compare'}
                </button>
              )}
            </div>
          )}
        </header>
        <div className="choice-filters">
          {viewsControl}
          <div className="discovery-query">
            <MagnifyingGlass size={19} aria-hidden="true" />
            <label className="sr-only" htmlFor="choice-search">
              Search your saved choices
            </label>
            <input
              ref={search}
              id="choice-search"
              type="search"
              maxLength={120}
              placeholder={plans ? 'Search plans' : 'Search choices'}
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear choice search"
                onClick={() => {
                  changeQuery('');
                  search.current?.focus();
                }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            className="button button-outline choice-filter-trigger"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={!!draft}
            onClick={(event) => {
              event.currentTarget.focus();
              setDraft({ list: filter.list, age, location: place });
            }}
          >
            <SlidersHorizontal size={18} aria-hidden="true" /> Filters{filterCount > 0 && ' · ' + filterCount}
          </button>
        </div>
        {draft && (
          <FilterSheet
            title="Discover filters"
            onDismiss={() => setDraft(null)}
            onClear={() => setDraft({ list: '', age: '', location: '' })}
            onApply={() => {
              if (draft.list !== filter.list || draft.age !== age || draft.location.trim() !== place)
                update({
                  list: draft.list,
                  location: draft.location.trim(),
                  view: draft.age || (older ? 'all' : view),
                  older: draft.age ? '1' : '',
                });
              setDraft(null);
            }}
          >
            <div className="search-filters">
              <label>
                Collection
                <select
                  value={draft.list}
                  onChange={(event) => setDraft({ ...draft, list: event.target.value })}
                >
                  <option value="">All collections</option>
                  <option value="inbox">Unfiled</option>
                  {filter.list && !collectionName && <option value={filter.list}>Selected collection</option>}
                  {lists.data?.lists
                    .filter((list) => list.kind === 'collection')
                    .map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Location
                <input
                  maxLength={120}
                  placeholder="City or neighborhood"
                  value={draft.location}
                  onChange={(event) => setDraft({ ...draft, location: event.target.value })}
                />
              </label>
              <label>
                Rediscover
                <select
                  value={draft.age}
                  onChange={(event) => setDraft({ ...draft, age: event.target.value })}
                >
                  <option value="">Any time</option>
                  <option value="favorite">Old favorites</option>
                  <option value="want">Still on my list</option>
                </select>
              </label>
              {draft.age && (
                <small>
                  {draft.age === 'favorite'
                    ? 'Saved at least 90 days ago, with no visits in the last 90 days.'
                    : 'Plans saved at least 30 days ago.'}
                </small>
              )}
            </div>
          </FilterSheet>
        )}
        {suggestion && (
          <div className="recall-suggestion">
            <RecallCover
              className="choice-keepsake"
              listId={suggestion.listId}
              list={suggestion.listId ? collections.get(suggestion.listId) : undefined}
            />
            <div>
              <span>Old favorites</span>
              <Link
                id="choice-suggestion"
                to={memorySourceHref(suggestion)}
                onClick={(event) => openChoice(event, choiceTarget(suggestion))}
              >
                {suggestion.title} <ArrowUpRight size={15} aria-hidden />
              </Link>
              <small>
                Saved in{' '}
                {new Date(suggestion.date + 'T00:00:00Z').toLocaleDateString('en-US', {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                })}
              </small>
            </div>
            <button
              type="button"
              className="button button-outline"
              onClick={() => {
                update({ view: 'favorite', older: '1' });
                search.current?.focus();
              }}
            >
              Browse old favorites <ArrowUpRight size={16} aria-hidden />
            </button>
          </div>
        )}
        {filterCount > 0 && (
          <div className="choice-hint" role="group" aria-label="Applied filters">
            {applied.map(({ key, label }) => (
              <button
                type="button"
                key={key}
                aria-label={`Remove ${label} filter`}
                onClick={() => {
                  update({ [key]: '' });
                  search.current?.focus();
                }}
              >
                {label} <X size={16} aria-hidden />
              </button>
            ))}
          </div>
        )}
        {lists.isError && (
          <p className="form-error" role="alert">
            Collections couldn’t load. <button onClick={() => void lists.refetch()}>Try again</button>
          </p>
        )}
        {plans && receipt && (
          <div className="choice-plan-receipt">
            <Check size={18} aria-hidden="true" />
            <div role="status">
              <strong>{receipt.title} marked as tried.</strong>
              <p>
                {receipt.visit &&
                  `${receipt.noun[0].toUpperCase() + receipt.noun.slice(1)} saved · Overall call · `}
                {receipt.decision ? decisionLabel(receipt.decision) : 'No opinion'}
                {receipt.hasNote && ' · Saved note kept'}
              </p>
            </div>
            <Link
              id="choice-receipt"
              ref={receiptLink}
              to={receipt.href}
              onClick={(event) => openChoice(event, receipt.target)}
              aria-label={`View item ${receipt.title}`}
            >
              View item <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        )}
        {comparing && (
          <Comparison
            panelRef={comparison}
            openChoice={openChoice}
            selected={selected}
            collections={collections}
            openVisit={(target, openerId) => showReader({ target, openerId, drawId: null })}
            clear={() => {
              clearComparison();
              requestAnimationFrame(() => search.current?.focus());
            }}
            remove={(id) => {
              setReplaceFirst(selected.length === 2 && choiceKey(selected[0]) === id);
              setSelection(selected.filter((entry) => choiceKey(entry) !== id));
              requestAnimationFrame(() => search.current?.focus());
            }}
          />
        )}
        {!parsed.success ? (
          <div className="error-banner" role="alert">
            This filter isn’t available. <button onClick={clear}>Clear filters</button>
          </div>
        ) : failed && !entries.length ? (
          <div className="error-banner" role="alert">
            {picking ? 'Your picks couldn’t load. ' : 'Your saved choices couldn’t load. '}
            <button onClick={() => (picking ? void picks.refetch() : void records.refetch())}>
              {picking ? 'Retry picks' : 'Try again'}
            </button>
            {filtered && <button onClick={clear}>Clear filters</button>}
          </div>
        ) : pending ? (
          <p role="status">{picking ? 'Finding a few choices…' : 'Finding your saved choices…'}</p>
        ) : entries.length ? (
          <div>
            {(plans ? planFilters : filtered && !picking) && (
              <button type="button" className="choice-clear" onClick={clear}>
                Clear filters
              </button>
            )}
            <div className={picking ? 'choice-grid' : 'choice-list'}>
              {entries.map((record) => {
                const selectionLabel = selected.includes(record) ? 'Selected' : 'Select';
                const source = {
                  name: record.listName,
                  list: record.listId ? collections.get(record.listId) : undefined,
                  unfiled: record.kind === 'unfiled',
                };
                return (
                  <article
                    key={`${record.kind}:${record.id}`}
                    className={plans ? 'choice-plan-row' : 'choice-card'}
                  >
                    <DiscoveryArtwork
                      {...source}
                      large={picking}
                      photo={
                        record.hasPhoto
                          ? { src: memoryPhotoHref(record), alt: `Saved photo for ${record.title}` }
                          : undefined
                      }
                    />
                    <div className="choice-detail">
                      <DiscoverySource {...source} location={record.location} />
                      <h2>
                        <Link
                          id={`choice-${record.kind}-${record.id}`}
                          to={memorySourceHref(record)}
                          onClick={(event) => openChoice(event, choiceTarget(record))}
                        >
                          {record.title}
                        </Link>
                      </h2>
                      {record.note && <p className="choice-note">{record.note}</p>}
                    </div>
                    {comparing ? (
                      <button
                        type="button"
                        className="choice-select"
                        aria-label={`${selectionLabel} ${record.title} for comparison`}
                        aria-pressed={selected.includes(record)}
                        disabled={selected.length === 2 && !selected.includes(record)}
                        onClick={() => {
                          setSelection(
                            selected.includes(record)
                              ? selected.filter((entry) => entry !== record)
                              : replaceFirst
                                ? [record, ...selected]
                                : [...selected, record],
                          );
                          setReplaceFirst(false);
                        }}
                      >
                        {selectionLabel}
                      </button>
                    ) : plans && record.wantToTry && choiceTarget(record) ? (
                      <button
                        type="button"
                        className="choice-mark-tried"
                        aria-label={`I tried it: ${record.title}`}
                        onClick={() => setReview(record)}
                      >
                        I tried it <ArrowUpRight size={16} aria-hidden="true" />
                      </button>
                    ) : (
                      <div className="choice-calls">
                        {record.reaction ? (
                          <CallBadge value={record.reaction} />
                        ) : (
                          !record.wantToTry && <span className="choice-no-call">No call</span>
                        )}
                        {record.wantToTry && (
                          <span className="choice-plan">
                            <BookmarkSimple size={18} aria-hidden="true" />
                            Want to try
                          </span>
                        )}
                      </div>
                    )}
                    {!plans && !comparing && <ArrowUpRight size={19} aria-hidden="true" />}
                    {picking && (
                      <p className="choice-pick-reason">
                        <strong>Why this pick</strong>
                        {record.evidence ? (
                          <PickEvidence
                            record={record}
                            evidence={record.evidence}
                            open={(target, openerId) => showReader({ target, openerId, drawId: draw.id })}
                          />
                        ) : (
                          <>
                            {record.wantToTry ? 'On your Want to try list.' : 'You marked this Favorite.'}
                            <span>Saved {formatDate(record.date)}</span>
                          </>
                        )}
                        {filter.q && <span>Matches “{filter.q}” in your saved details.</span>}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
            {!picking && records.isFetchNextPageError && (
              <p className="form-error" role="alert">
                More choices couldn’t load.{' '}
                <button onClick={() => void showMore()}>Retry more choices</button>
              </p>
            )}
            {!picking && records.isRefetchError && (
              <p className="form-error" role="alert">
                Your choices couldn’t refresh.{' '}
                <button onClick={() => void records.refetch()}>Try again</button>
              </p>
            )}
            {!picking && records.hasNextPage && !records.isFetchNextPageError && (
              <button
                className="button button-outline choice-more"
                disabled={records.isFetchingNextPage}
                onClick={() => void showMore()}
              >
                {records.isFetchingNextPage ? 'Loading…' : 'Show more choices'}
              </button>
            )}
          </div>
        ) : (
          <CabinetEmptyState
            art={<ArchiveIllustration kind="search" />}
            title={
              picking
                ? 'No picks here yet.'
                : plans && !planFilters
                  ? 'No plans here yet.'
                  : filtered
                    ? 'Nothing here yet.'
                    : 'Your next pick starts here.'
            }
            description={
              picking
                ? planFilters
                  ? 'Try another search or filter, or see all matches.'
                  : view === 'favorite'
                    ? 'Mark something Favorite to pick it again.'
                    : view === 'want'
                      ? 'Save something to Want to try. It can be a future pick.'
                      : 'Picks come from your Favorites and things saved to Want to try.'
                : plans && !planFilters
                  ? 'Items you save to Want to try will show up here.'
                  : filtered
                    ? 'Try another word or browse all your saved choices.'
                    : 'Save a name to get started. Mark it Favorite or Want to try to include it in Pick for me.'
            }
          >
            {!picking &&
              ((plans ? planFilters : filtered) ? (
                <button className="button button-outline" onClick={clear}>
                  Clear filters
                </button>
              ) : (
                <button className="button button-accent" onClick={() => requestAddEntry()}>
                  Add your first item
                </button>
              ))}
          </CabinetEmptyState>
        )}
      </section>
      {reader && (
        <SavedRecordReader
          key={`${reader.target.kind}:${reader.target.listId}:${reader.target.id}`}
          target={reader.target}
          beforeEdit={() =>
            client.setQueryData<DiscoverReturn>(['discover-return', location.key], {
              compareMode,
              selection: selected,
              replaceFirst,
              draw,
              receipt,
            })
          }
          onClose={() => void navigate(-1)}
          restoreFocus={() => document.getElementById(reader.openerId) ?? search.current}
          onOpenLog={(id) => {
            const { listId } = reader.target;
            if (listId) showReader({ ...reader, target: { kind: 'log', id, listId } }, true);
          }}
        />
      )}
      {review && reviewTarget && (
        <PlanReviewDialog
          target={reviewTarget}
          listName={review.listName}
          onClose={() => setReview(null)}
          onSaved={(record, visit) => {
            focusReceipt.current = true;
            setReceipt({
              id: review.id,
              target: reviewTarget,
              title: record.title,
              href: memorySourceHref(review),
              decision: record.decision,
              hasNote: !!record.note,
              visit,
              noun: experienceCopy(record.type, review.listName).noun,
            });
            setReview(null);
          }}
        />
      )}
    </main>
  );
}

function PickEvidence({
  record,
  evidence,
  open,
}: {
  record: MemoryRecord;
  evidence: NonNullable<MemoryRecord['evidence']>;
  open: OpenVisit;
}) {
  const target: SavedRecordTarget = evidence.listId
    ? { kind: 'log', id: evidence.id, listId: evidence.listId }
    : { kind: 'inbox', listId: null, id: evidence.itemId, visitId: evidence.id };
  return (
    <>
      {evidence.shared ? (
        <span>
          “{evidence.shared}” also appears in your Favorite entry for {evidence.title}.
        </span>
      ) : (
        <span>
          {record.wantToTry ? 'Still on your list.' : 'You marked this Favorite.'}{' '}
          {evidence.reaction ? `Last time you chose ${decisionLabel(evidence.reaction)}.` : ''}
        </span>
      )}
      {!evidence.shared && evidence.note && <span className="pick-quote">“{evidence.note}”</span>}
      <button
        type="button"
        className="evidence-link"
        id={'evidence-' + record.id}
        onClick={(e) => open(target, e.currentTarget.id)}
      >
        Read the {formatDate(evidence.date)} entry <ArrowUpRight size={15} aria-hidden />
      </button>
    </>
  );
}

function choiceKey(record: MemoryRecord) {
  return `${record.kind}:${record.id}`;
}
type OpenVisit = (target: SavedRecordTarget, openerId: string) => void;
function Comparison({
  panelRef,
  openChoice,
  selected,
  collections,
  openVisit,
  remove,
  clear,
}: {
  panelRef: RefObject<HTMLElement | null>;
  openChoice: (event: MouseEvent<HTMLAnchorElement>, target: SavedRecordTarget | undefined) => void;
  selected: MemoryRecord[];
  collections: Map<string, ListSummary>;
  openVisit: OpenVisit;
  clear: () => void;
  remove: (key: string) => void;
}) {
  const histories = useQueries({ queries: selected.map(comparisonQuery) });
  return (
    <section ref={panelRef} tabIndex={-1} className="choice-comparison" aria-label="Side by side">
      <header>
        <p role="status">{comparisonSummary(selected, histories)}</p>
        {selected.length > 0 && (
          <button type="button" onClick={clear} aria-label="Clear comparison">
            Clear
          </button>
        )}
      </header>
      <div>
        {selected.map((record, index) => {
          const history = histories[index];
          const total = history.data?.total;
          const noun = experienceCopy(record.type, record.listName).noun;
          const plural = noun === 'entry' ? 'entries' : noun + 's';
          const detail = [record.location, total ? `${total} ${total === 1 ? noun : plural}` : '']
            .filter(Boolean)
            .join(' · ');
          const replace = selected.length === 2;
          return (
            <article key={choiceKey(record)}>
              <div className="pair-top">
                <DiscoveryArtwork
                  large
                  name={record.listName}
                  list={record.listId ? collections.get(record.listId) : undefined}
                  unfiled={record.kind === 'unfiled'}
                  photo={record.hasPhoto ? { src: memoryPhotoHref(record), alt: '' } : undefined}
                />
                <div>
                  <small>{record.listName}</small>
                  <h2>
                    <Link
                      id={`compare-${record.kind}-${record.id}`}
                      to={memorySourceHref(record)}
                      onClick={(event) => openChoice(event, choiceTarget(record))}
                    >
                      {record.title} <ArrowUpRight size={16} aria-hidden="true" />
                    </Link>
                  </h2>
                  {record.wantToTry ? (
                    <strong>Want to try</strong>
                  ) : record.reaction ? (
                    <Reaction value={record.reaction} />
                  ) : (
                    <strong>No call</strong>
                  )}
                </div>
              </div>
              <div className="saved-copy">
                {detail && <p className="comparison-detail">{detail}</p>}
                <p>{record.note?.trim() || record.version?.trim() || 'No note'}</p>
              </div>
              <ComparisonHistory record={record} history={history} noun={noun} openVisit={openVisit} />
              <button
                type="button"
                className={replace ? 'swap' : 'remove'}
                aria-label={
                  replace ? `Replace ${record.title} in comparison` : `Remove ${record.title} from comparison`
                }
                onClick={() => remove(choiceKey(record))}
              >
                {replace ? 'Replace' : <X size={17} aria-hidden="true" />}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

type History = Awaited<ReturnType<typeof api.recentVisits>>;
function comparisonQuery(record: MemoryRecord) {
  const id = record.itemId ?? record.id;
  return {
    queryKey: ['patterns', 'comparison', record.kind, id],
    queryFn: async (): Promise<History> => {
      if (record.kind !== 'unfiled') return api.recentVisits(id);
      const { entry } = await api.inboxEntry(record.id);
      const visits = inboxHistory(entry);
      return {
        total: visits.length,
        visits: visits.slice(0, 4).map((v) => ({
          id: v.id,
          happenedOn: v.happenedOn,
          reaction: v.context.reaction,
          note: v.note,
          detail: v.note.trim() ? undefined : entryDetails(v.context),
        })),
      };
    },
    retry: false,
  };
}
function comparisonSummary(selected: MemoryRecord[], histories: UseQueryResult<History>[]) {
  if (!selected.length) return 'Select two choices to compare.';
  if (selected.length === 1) return '1 of 2 selected';
  const [a, b] = selected;
  const [left, right] = histories.map((h) => h.data?.visits[0]?.reaction);
  const calls =
    a.reaction && b.reaction && !a.wantToTry && !b.wantToTry
      ? a.reaction === b.reaction
        ? 'Same overall call'
        : 'Different overall calls'
      : '';
  const [first, second] = selected.map((record) => experienceCopy(record.type, record.listName).noun);
  const plural = first === second && first !== 'entry' ? first + 's' : 'entries';
  const latest = left && right ? (left === right ? 'Same' : 'Different') + ' last ' + plural : '';
  return [calls, latest].filter(Boolean).join(' · ') || 'Comparing two choices';
}

function ComparisonHistory({
  record,
  history,
  noun,
  openVisit,
}: {
  record: MemoryRecord;
  history: UseQueryResult<History>;
  noun: string;
  openVisit: OpenVisit;
}) {
  if (history.isError)
    return (
      <div className="last" role="alert">
        Visits couldn’t load.{' '}
        <button type="button" onClick={() => void history.refetch()}>
          Try again
        </button>
      </div>
    );
  if (!history.data)
    return (
      <div className="last" role="status">
        Loading visits…
      </div>
    );
  const { visits, total } = history.data;
  const plural = noun === 'entry' ? 'entries' : noun + 's';
  const latest = visits[0];
  const timeline = visits.slice().reverse();
  const first = timeline[0]?.reaction;
  const split = timeline.findIndex((v) => v.reaction !== first);
  const streak =
    first &&
    latest?.reaction &&
    split > 0 &&
    timeline.slice(split).every((v) => v.reaction === latest.reaction)
      ? `${decisionLabel(first)} → ${decisionLabel(latest.reaction)}`
      : null;
  if (!latest)
    return (
      <div className="last">
        <b>Saved {formatDate(record.date)}</b>
        <p>No {plural} recorded.</p>
      </div>
    );
  const detail = latest.note?.trim() || latest.detail;
  return (
    <>
      <div className="past">
        {streak && (
          <div className="shift">
            <b>{streak}</b>
            <span>
              {timeline.length - split === 1 ? 'Last ' + noun : `Last ${timeline.length - split} ${plural}`}
            </span>
          </div>
        )}
        <div className="pair-row">
          <b>{noun[0].toUpperCase() + noun.slice(1)} history</b>
          {total > 1 && (
            <span>
              {total > visits.length ? 'Latest 4 ' : ''}
              <span className="chrono">Oldest first</span>
            </span>
          )}
        </div>
        <div className="mini">
          {timeline.map((visit) => {
            const label = [
              record.title,
              formatDate(visit.happenedOn),
              decisionLabel(visit.reaction) || 'No reaction',
            ].join(' · ');
            return (
              <button
                type="button"
                key={visit.id}
                id={`compare-visit-${visit.id}`}
                title={label}
                aria-label={label}
                onClick={(event) =>
                  openVisit(
                    record.listId
                      ? { kind: 'log', listId: record.listId, id: visit.id }
                      : { kind: 'inbox', listId: null, id: record.id, visitId: visit.id },
                    event.currentTarget.id,
                  )
                }
              >
                {visit.reaction ? (
                  <CallFace value={visit.reaction} />
                ) : (
                  <CalendarBlank size={24} aria-hidden="true" />
                )}
                <time dateTime={visit.happenedOn}>{visitDate.format(new Date(visit.happenedOn))}</time>
              </button>
            );
          })}
        </div>
      </div>
      <div className="last">
        <div className="pair-row">
          <b>Last {noun}</b>
          <time dateTime={latest.happenedOn}>{formatDate(latest.happenedOn)}</time>
        </div>
        {latest.reaction && <Reaction value={latest.reaction} />}
        {detail && <p>{detail}</p>}
      </div>
    </>
  );
}
