import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookmarkSimple,
  CaretDown,
  Check,
  MagnifyingGlass,
  Shuffle,
  Stack,
  X,
} from '@phosphor-icons/react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api';
import { usePageTitle } from '../hooks/usePageTitle';
import { memoryFilter, memoryPhotoHref, memorySourceHref, type MemoryRecord } from '../shared/memories';
import { decisionLabel } from '../shared/decisions';
import type { ItemDecision } from '../shared/models';
import type { SavedRecordTarget } from '../shared/record-links';
import { requestAddEntry } from '../shared/quick-entry';
import { CallBadge } from '../components/PersonalCall';
import { CabinetEmptyState } from '../components/CabinetEmptyState';
import { ArchiveIllustration } from '../components/ArchiveIllustration';
import { SavedRecordReader } from '../components/SavedRecordReader';
import { PlanReviewDialog } from '../components/PlanReviewDialog';
import { DiscoveryArtwork, DiscoverySource } from '../components/DiscoveryArtwork';
import '../discovery.css';
import '../choose.css';

const views = [
  { id: 'all', label: 'All saved' },
  { id: 'want', label: 'Want to try' },
  { id: 'favorite', label: 'Favorites' },
] as const;

type PickReaderState = { target: SavedRecordTarget; drawId: string; openerId: string };
type PlanReceipt = {
  id: string;
  title: string;
  href: string;
  decision: ItemDecision | null;
  hasNote: boolean;
};

function choiceTarget(record: MemoryRecord) {
  if (record.kind === 'unfiled') return { kind: 'inbox' as const, id: record.id, listId: null };
  if (record.kind === 'saved' && record.listId)
    return { kind: 'item' as const, id: record.itemId ?? record.id, listId: record.listId };
}

export function ChoosePage() {
  usePageTitle('Discover');
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = views.find(({ id }) => id === params.get('view'))?.id ?? 'all';
  const older = params.get('older') === '1' && view !== 'all';
  const [comparing, setComparing] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const query = params.get('q') ?? '';
  const [term, setTerm] = useState(query.trim());
  const search = useRef<HTMLInputElement>(null);
  const resultSection = useRef<HTMLElement>(null);
  const pickButton = useRef<HTMLButtonElement>(null);
  const receiptLink = useRef<HTMLAnchorElement>(null);
  const [review, setReview] = useState<MemoryRecord | null>(null);
  const [receipt, setReceipt] = useState<PlanReceipt | null>(null);
  const scope = JSON.stringify([view, older, query.trim(), params.get('list') ?? '']);
  const [draw, setDraw] = useState<{ id: string; scope: string; exclude: string } | null>(() =>
    location.state?.pickOnOpen ? { id: location.key, scope, exclude: '' } : null,
  );
  const picking = draw?.scope === scope;
  const plans = view === 'want' && !picking;
  const readerState = (location.state as { pickReader?: PickReaderState } | null)?.pickReader;
  const reader = picking && readerState?.drawId === draw?.id ? readerState : undefined;
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const parsed = memoryFilter.safeParse({
    mode: 'saved',
    ...(older ? { rediscover: view === 'want' ? 'plans' : 'favorites' } : {}),
    q: term,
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
    queryKey: ['patterns', 'choice-picks', scope, draw?.id],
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
  const selected = entries.filter((record) => selection.includes(choiceKey(record)));
  const planFilters = Boolean(query || filter.list || older);
  const filtered = Boolean(query || filter.list || view !== 'all');
  const pending = picking ? picks.isPending : records.isPending;
  const failed = picking ? picks.isError : records.isError;
  useEffect(() => {
    if (picking && picks.isSuccess && !picks.isFetching)
      resultSection.current?.focus({ preventScroll: true });
  }, [picking, picks.isSuccess, picks.isFetching, picks.dataUpdatedAt]);
  function toggleCompare() {
    setSelection([]);
    setComparing(!comparing);
  }
  function pick() {
    setComparing(false);
    setSelection([]);
    setDraw({
      id: crypto.randomUUID(),
      scope,
      exclude: picking ? entries.map((record) => record.id).join(',') : '',
    });
  }
  function showReader(pickReader: PickReaderState, replace = false) {
    void navigate(
      { pathname: location.pathname, search: location.search },
      { state: { pickReader }, replace, preventScrollReset: true },
    );
  }
  function openPick(event: MouseEvent<HTMLAnchorElement>, record: MemoryRecord) {
    if (!draw || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;

    const target = choiceTarget(record);
    if (!target) return;

    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    showReader({ target, drawId: draw.id, openerId: event.currentTarget.id });
  }
  function browse() {
    setDraw(null);
    requestAnimationFrame(() => pickButton.current?.focus());
  }
  function update(patch: Record<string, string>) {
    setDraw(null);
    setReceipt(null);
    setSelection([]);
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value && !(key === 'view' && value === 'all')) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  }
  function clear() {
    setDraw(null);
    setReceipt(null);
    setSelection([]);
    setParams(plans ? { view: 'want' } : {}, { replace: true });
    search.current?.focus();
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
          </div>
        </header>
        {!picking && (
          <div className="choice-modes" role="group" aria-label="Discover choices">
            <button
              aria-pressed={older && view === 'favorite'}
              onClick={() => update({ view: 'favorite', older: older && view === 'favorite' ? '' : '1' })}
            >
              Old favorites
            </button>
            <button
              aria-pressed={older && view === 'want'}
              onClick={() => update({ view: 'want', older: older && view === 'want' ? '' : '1' })}
            >
              Still on my list
            </button>
            <button aria-pressed={comparing} onClick={toggleCompare}>
              Compare two
            </button>
          </div>
        )}
        {older && (
          <p className="choice-hint">
            {view === 'want'
              ? 'Plans saved at least 30 days ago.'
              : 'Favorites saved at least 90 days ago with no visits in the last 90 days.'}
          </p>
        )}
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
              onChange={(event) => update({ q: event.target.value })}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear choice search"
                onClick={() => {
                  update({ q: '' });
                  search.current?.focus();
                }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <label className="choice-collection">
            <span className="sr-only">Collection</span>
            <Stack size={18} aria-hidden="true" />
            <select value={filter.list} onChange={(event) => update({ list: event.target.value })}>
              <option value="">All collections</option>
              <option value="inbox">Unfiled</option>
              {lists.data?.lists
                .filter((list) => list.kind === 'collection')
                .map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
            </select>
            <CaretDown size={16} aria-hidden="true" />
          </label>
        </div>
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
                {receipt.decision ? decisionLabel(receipt.decision) : 'No opinion'}
                {receipt.hasNote && ' · Saved note kept'}
              </p>
            </div>
            <Link ref={receiptLink} to={receipt.href} aria-label={`View item ${receipt.title}`}>
              View item <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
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
            {comparing && (
              <Comparison
                selected={selected}
                remove={(id) => setSelection(selection.filter((key) => key !== id))}
              />
            )}
            <div className={picking ? 'choice-grid' : 'choice-list'}>
              {entries.map((record) => {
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
                      <DiscoverySource {...source} />
                      <h2>
                        <Link
                          id={`choice-${record.kind}-${record.id}`}
                          to={memorySourceHref(record)}
                          onClick={picking ? (event) => openPick(event, record) : undefined}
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
                        aria-label={`Compare ${record.title}`}
                        aria-pressed={selected.includes(record)}
                        disabled={selected.length === 2 && !selected.includes(record)}
                        onClick={() =>
                          setSelection(
                            selected.includes(record)
                              ? selection.filter((key) => key !== choiceKey(record))
                              : [...selected.map(choiceKey), choiceKey(record)],
                          )
                        }
                      >
                        {selected.includes(record) ? 'Selected' : 'Select'}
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
                        {record.wantToTry ? 'On your Want to try list.' : 'You marked this Favorite.'}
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
                ? query || filter.list
                  ? 'Try another word or collection, or see all matches.'
                  : view === 'favorite'
                    ? 'Mark something Favorite to pick it again.'
                    : view === 'want'
                      ? 'Save something to Want to try. It can be a future pick.'
                      : 'Picks come from your Favorites and things saved to Want to try.'
                : plans && !planFilters
                  ? 'Items you save to Want to try will show up here.'
                  : filtered
                    ? 'Try another word or browse all your saved choices.'
                    : 'Save something you liked, or something you want to try. Your choices will be here.'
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
          onClose={() => void navigate(-1)}
          restoreFocus={() => document.getElementById(reader.openerId)}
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
          onSaved={(record) => {
            setReceipt({
              id: review.id,
              title: record.title,
              href: memorySourceHref(review),
              decision: record.decision,
              hasNote: !!record.note,
            });
            setReview(null);
            requestAnimationFrame(() => receiptLink.current?.focus());
          }}
        />
      )}
    </main>
  );
}

function choiceKey(record: MemoryRecord) {
  return `${record.kind}:${record.id}`;
}
function Comparison({ selected, remove }: { selected: MemoryRecord[]; remove: (key: string) => void }) {
  return (
    <section className="choice-comparison" aria-label="Side by side">
      <p role="status">
        {selected.length === 2
          ? 'Comparing two choices'
          : selected.length === 1
            ? 'Select one more choice.'
            : 'Select two choices to compare.'}
      </p>
      <div>
        {selected.map((record) => (
          <article key={choiceKey(record)}>
            <small>
              {record.listName} · {record.date}
            </small>
            <h2>
              <Link to={memorySourceHref(record)}>
                {record.title} <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </h2>
            <strong>{record.wantToTry ? 'Want to try' : decisionLabel(record.reaction) || 'No call'}</strong>
            {record.location && <p>{record.location}</p>}
            <p>{record.note || 'No note'}</p>
            <button
              aria-label={`Remove ${record.title} from comparison`}
              onClick={() => remove(choiceKey(record))}
            >
              Remove
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
