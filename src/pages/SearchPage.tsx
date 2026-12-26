import { formatDate } from '../format';
import { inboxVisitHref, recordHref } from '../shared/record-links';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { usePageTitle } from '../hooks/usePageTitle';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  MagnifyingGlass,
  ArrowRight,
  BookmarkSimple,
  SlidersHorizontal,
  Heart,
  MinusCircle,
  X,
} from '@phosphor-icons/react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { CabinetEmptyState } from '../components/CabinetEmptyState';
import { ArchiveIllustration } from '../components/ArchiveIllustration';
import { FilterSheet } from '../components/FilterSheet';
import type { ListSummary, SearchResult } from '../shared/models';
import { searchFilter, type SearchFilter, type SearchScope } from '../shared/search';
import { CallBadge } from '../components/PersonalCall';
import { personalCalls } from '../shared/decisions';
import { DiscoveryArtwork, DiscoverySource } from '../components/DiscoveryArtwork';
import '../discovery.css';
import '../search.css';

const resultKey = (result: SearchResult) =>
  `${result.kind}-${result.id}${result.visitId ? '-' + result.visitId : ''}`;
type SearchControls = Omit<SearchFilter, 'offset'>;
const emptyControls: SearchControls = {
  list: '',
  status: 'all',
  call: '',
  scope: 'all',
  basis: undefined,
  from: undefined,
  to: undefined,
  location: undefined,
};
const searchScopes = [
  ['all', 'All'],
  ['lists', 'Collections'],
  ['inbox', 'Unfiled'],
  ['items', 'Items'],
  ['logs', 'Experiences'],
] as const;
const quickSearches = [
  { label: 'Favorites', icon: Heart, filter: { call: 'favorite' } },
  { label: 'Want to try', icon: BookmarkSimple, filter: { status: 'want' } },
  { label: 'No call', icon: MinusCircle, filter: { call: 'none' } },
] as const;

export function SearchPage() {
  usePageTitle('Search');
  const [params, setParams] = useSearchParams();
  const routeQuery = params.get('q') ?? '';
  const filters = useMemo(() => {
    const parsed = searchFilter.safeParse(Object.fromEntries(params));
    return parsed.success ? parsed.data : searchFilter.parse({});
  }, [params]);
  const latestSearch = useRef({ filters, query: routeQuery });
  useLayoutEffect(() => {
    latestSearch.current = { filters, query: routeQuery };
  }, [filters, routeQuery]);
  const { scope, list, status, call } = filters;
  const { from, to, location, basis } = filters;
  const hasFilters = Boolean(list || call || status !== 'all' || from || to || location || basis);
  const scopeKey = JSON.stringify([scope, list, status, call, from, to, location, basis]);
  const collections = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  const suggestions = collections.data?.lists
    .filter((entry) => entry.kind === 'collection' && !entry.archived && entry.itemCount)
    .slice(0, 4);
  const listsById = new Map(collections.data?.lists.map((list) => [list.id, list]));
  const [query, setQuery] = useState(routeQuery);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const allScope = useRef<HTMLButtonElement>(null);
  const activeChips: ({ key: keyof SearchControls; label: string } | '' | false)[] = [
    from ? { key: 'from', label: 'From ' + formatDate(from) } : false,
    to ? { key: 'to', label: 'Through ' + formatDate(to) } : false,
    location ? { key: 'location', label: location } : false,
    basis ? { key: 'basis', label: basis === 'visit' ? 'This experience' : 'Overall call' } : false,
    list && {
      key: 'list',
      label:
        list === 'inbox'
          ? 'Unfiled'
          : (collections.data?.lists.find(({ id }) => id === list)?.name ?? 'Selected collection'),
    },
    status !== 'all' && { key: 'status', label: status === 'tried' ? 'Tried' : 'Want to try' },
    call && { key: 'call', label: personalCalls.find(({ value }) => value === call)?.label ?? 'No call' },
    scope !== 'all' && { key: 'scope', label: searchScopes.find(([value]) => value === scope)?.[1] ?? scope },
  ];
  useEffect(() => setQuery(routeQuery), [routeQuery]);
  const [term, setTerm] = useState(query.trim());
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const tooManyWords = term.split(/\s+/u).length > 12;
  const canSearch = !tooManyWords && (term.length >= 2 || (!term && hasFilters));
  const results = useInfiniteQuery({
    queryKey: ['patterns', 'search', term, scopeKey],
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => api.search(term, signal, { ...filters, offset: pageParam }),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    enabled: canSearch,
  });
  const rememberOpener = useReturnFocus(canSearch && !results.isPending, undefined, 'archive-search');
  const entries = [
    ...new Map(
      results.data?.pages.flatMap((page) => page.results).map((result) => [resultKey(result), result]),
    ).values(),
  ];
  const listResults = entries.filter((result) => result.kind === 'list');
  const itemResults = entries.filter((result) => result.kind === 'item');
  const inboxResults = entries.filter((result) => result.kind === 'inbox');
  const logResults = entries.filter((result) => result.kind === 'log');
  const groups: { scope: Exclude<SearchScope, 'all'>; label: string; results: SearchResult[] }[] = [
    { scope: 'inbox', label: 'Unfiled', results: inboxResults },
    { scope: 'lists', label: 'Collections', results: listResults },
    { scope: 'items', label: 'Items', results: itemResults },
    { scope: 'logs', label: 'Experiences', results: logResults },
  ];
  const visibleGroups = (
    scope === 'all'
      ? groups
      : groups.filter((group) => group.scope === scope || (scope === 'logs' && group.scope === 'inbox'))
  ).filter((group) => group.results.length);
  const visibleCount = visibleGroups.reduce((total, group) => total + group.results.length, 0);
  const matchPattern = visibleCount ? searchMatchPattern(term) : null;

  function updateSearch(patch: Partial<SearchFilter>, nextQuery = latestSearch.current.query) {
    const next = new URLSearchParams();
    // Another interaction can arrive before the router commits the new URL.
    const update = { ...latestSearch.current.filters, ...patch };
    latestSearch.current = { filters: update, query: nextQuery };
    if (nextQuery.trim()) next.set('q', nextQuery);
    if (update.scope !== 'all') next.set('scope', update.scope);
    if (update.list) next.set('list', update.list);
    if (update.status !== 'all') next.set('status', update.status);
    if (update.call) next.set('call', update.call);
    for (const key of ['from', 'to', 'location', 'basis'] as const)
      if (update[key]) next.set(key, update[key]);
    setParams(next, { replace: true });
  }
  function clearQuery() {
    setQuery('');
    updateSearch({}, '');
    input.current?.focus();
  }
  // Wait for React to commit the new rows, including after a failed page is retried.
  const pendingPage = useRef<{ term: string; scopeKey: string; shown: Set<string> } | null>(null);
  function showMore() {
    pendingPage.current = { term, scopeKey, shown: new Set(entries.map(resultKey)) };
    void results.fetchNextPage();
  }
  useLayoutEffect(() => {
    const pending = pendingPage.current;
    if (!pending || results.isFetchingNextPage) return;
    pendingPage.current = null;
    if (
      results.isError ||
      pending.term !== term ||
      pending.scopeKey !== scopeKey ||
      input.current?.value.trim() !== term
    )
      return;
    const first = results.data?.pages.at(-1)?.results.find((entry) => !pending.shown.has(resultKey(entry)));
    if (first) document.getElementById('search-' + resultKey(first))?.focus();
  }, [results.data, results.isFetchingNextPage, results.isError, term, scopeKey]);
  return (
    <main className="discovery-page search-page">
      <header className="discovery-head">
        <h1>Find that thing.</h1>
      </header>
      <div className="search-query-row rv-query">
        <div className="discovery-query">
          <MagnifyingGlass size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="archive-search">
            Search your archive
          </label>
          <input
            id="archive-search"
            enterKeyHint="search"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
            }}
            ref={input}
            autoFocus={!canSearch && !hasFilters && scope === 'all'}
            placeholder="Search your archive"
            maxLength={120}
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              updateSearch({}, next);
            }}
          />
          {query && (
            <button className="search-clear" type="button" aria-label="Clear search" onClick={clearQuery}>
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          ref={filterButton}
          className="button button-outline search-filter-trigger"
          type="button"
          aria-haspopup="dialog"
          aria-expanded={filtersOpen}
          onClick={(event) => {
            event.currentTarget.focus();
            setFiltersOpen(true);
          }}
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
          Filters
        </button>
      </div>
      {activeChips.some(Boolean) && (
        <div className="search-filter-chips rv-chips" role="group" aria-label="Active filters">
          {activeChips.map(
            (chip) =>
              chip && (
                <button
                  className="filter-chip"
                  key={chip.key}
                  type="button"
                  aria-label={`Remove ${chip.label} filter`}
                  onClick={(event) => {
                    const button = event.currentTarget;
                    const next =
                      (button.nextElementSibling?.matches('.filter-chip')
                        ? button.nextElementSibling
                        : button.previousElementSibling) ?? filterButton.current;
                    if (next instanceof HTMLElement) next.focus();
                    updateSearch({ [chip.key]: emptyControls[chip.key] });
                  }}
                >
                  <span>
                    {chip.label}
                    <X size={13} aria-hidden="true" />
                  </span>
                </button>
              ),
          )}
          {activeChips.filter(Boolean).length > 1 && (
            <button
              type="button"
              className="clear-search-filters"
              onClick={() => {
                updateSearch(emptyControls);
                filterButton.current?.focus();
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {filtersOpen && (
        <SearchFilterSheet
          initialFilters={filters}
          lists={collections.data?.lists}
          collectionsFailed={collections.isError}
          retryCollections={() => void collections.refetch()}
          onDismiss={() => setFiltersOpen(false)}
          onApply={(draft) => {
            updateSearch(draft);
            setFiltersOpen(false);
          }}
        />
      )}
      {collections.isError && (
        <p className="form-error" role="alert">
          Collections couldn’t load. <button onClick={() => void collections.refetch()}>Try again</button>
        </p>
      )}
      {tooManyWords ? (
        <p role="status">Search with up to 12 words.</p>
      ) : !canSearch ? (
        <>
          <CabinetEmptyState
            art={<ArchiveIllustration kind="search" />}
            title="Somewhere in here."
            description={
              term.length === 1
                ? hasFilters
                  ? 'Type one more character or clear the text to use your filters.'
                  : 'Type one more character to search.'
                : scope === 'all'
                  ? 'Enter two or more characters, or choose a filter.'
                  : 'Enter two or more characters to search this result type.'
            }
          >
            {term.length === 1 && hasFilters && (
              <button className="button button-outline" onClick={clearQuery}>
                Clear text and keep filters
              </button>
            )}
            {!query.trim() && !hasFilters && scope === 'all' && (
              <div className="search-quick" role="group" aria-label="Quick filters">
                {quickSearches.map(({ label, icon: Icon, filter }) => (
                  <button
                    type="button"
                    key={label}
                    onClick={() => {
                      filterButton.current?.focus();
                      updateSearch(filter);
                    }}
                  >
                    <Icon size={17} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
            )}
          </CabinetEmptyState>
          {!query.trim() && !hasFilters && scope === 'all' && !!suggestions?.length && (
            <section className="search-collections" aria-label="Search in a collection">
              <h2>Search in a collection</h2>
              <div>
                {suggestions.map((entry) => (
                  <button
                    type="button"
                    key={entry.id}
                    onClick={() => {
                      input.current?.focus();
                      updateSearch({ list: entry.id });
                    }}
                  >
                    <DiscoveryArtwork name={entry.name} list={entry} unfiled={false} archived={false} />
                    <span>{entry.name}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <section className="search-results">
          <div className="discovery-results-head">
            <p role="status">
              {results.isPending
                ? 'Searching…'
                : `${results.hasNextPage ? 'SHOWING ' : ''}${visibleCount} ${visibleCount === 1 ? 'RESULT' : 'RESULTS'}`}
            </p>
            <div className="discovery-tabs" role="group" aria-label="Filter search results">
              {searchScopes.map(([nextScope, label]) => (
                <button
                  ref={nextScope === 'all' ? allScope : undefined}
                  key={nextScope}
                  type="button"
                  aria-pressed={scope === nextScope}
                  onClick={() => updateSearch({ scope: nextScope })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {results.isPending ? null : results.isError && !entries.length ? (
            <div className="error-banner" role="alert">
              Search isn't available right now.{' '}
              <button onClick={() => void results.refetch()}>Try again</button>
            </div>
          ) : visibleCount ? (
            visibleGroups.map((group) => (
              <SearchGroup
                key={group.scope}
                label={group.label}
                results={group.results}
                matchPattern={matchPattern}
                listsById={listsById}
                onOpen={rememberOpener}
              />
            ))
          ) : (
            <CabinetEmptyState
              art={<ArchiveIllustration kind="search" />}
              title="No sign of it."
              description={
                scope === 'all' && !hasFilters
                  ? 'Try a shorter search or a different spelling.'
                  : 'No matches with this filter.'
              }
            >
              {scope !== 'all' && (
                <button
                  className="button button-outline"
                  onClick={() => {
                    updateSearch({ scope: 'all' });
                    const target = window.matchMedia?.('(max-width: 1080px)').matches
                      ? filterButton.current
                      : allScope.current;
                    target?.focus();
                  }}
                >
                  Search all categories
                </button>
              )}
            </CabinetEmptyState>
          )}
          {results.isFetchNextPageError && (
            <p className="form-error" role="alert">
              More results couldn’t load. Your current results are still here.
            </p>
          )}
          {results.hasNextPage && (
            <button
              className="button button-outline search-more"
              type="button"
              disabled={results.isFetchingNextPage}
              onClick={() => void showMore()}
            >
              {results.isFetchingNextPage
                ? 'Loading…'
                : results.isFetchNextPageError
                  ? 'Retry more results'
                  : 'Show more results'}
            </button>
          )}
        </section>
      )}
    </main>
  );
}

function SearchFilterFields({
  filters: { list, status, call, scope },
  lists,
  onChange,
}: {
  filters: SearchControls;
  lists: ListSummary[] | undefined;
  onChange: (patch: Partial<SearchControls>) => void;
}) {
  return (
    <>
      <label>
        <span>Collection</span>
        <select value={list} onChange={(event) => onChange({ list: event.target.value })}>
          <option value="">All collections</option>
          <option value="inbox">Unfiled</option>
          {list &&
            list !== 'inbox' &&
            !lists?.some(({ id, kind }) => id === list && kind === 'collection') && (
              <option value={list}>Selected collection</option>
            )}
          {lists
            ?.filter(({ kind }) => kind === 'collection')
            .map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </select>
      </label>
      <label>
        <span>Tried status</span>
        <select
          value={status}
          onChange={(event) => onChange({ status: event.target.value as SearchControls['status'] })}
        >
          <option value="all">All saved</option>
          <option value="tried">Tried</option>
          <option value="want">Want to try</option>
        </select>
      </label>
      <label>
        <span>Your call</span>
        <select
          value={call}
          onChange={(event) => onChange({ call: event.target.value as SearchControls['call'] })}
        >
          <option value="">All calls</option>
          {personalCalls.map(({ value, label }) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
          <option value="none">No call</option>
        </select>
      </label>
      <label>
        <span>Result type</span>
        <select value={scope} onChange={(event) => onChange({ scope: event.target.value as SearchScope })}>
          {searchScopes.map(([value, label]) => (
            <option value={value} key={value}>
              {value === 'all' ? 'All types' : label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function SearchFilterSheet({
  initialFilters,
  lists,
  collectionsFailed,
  retryCollections,
  onDismiss,
  onApply,
}: {
  initialFilters: SearchControls;
  lists: ListSummary[] | undefined;
  collectionsFailed: boolean;
  retryCollections: () => void;
  onDismiss: () => void;
  onApply: (draft: SearchControls) => void;
}) {
  const [draft, setDraft] = useState(initialFilters);
  const now = new Date();
  const year = now.getFullYear();
  const thisMonth = String(now.getMonth() + 1).padStart(2, '0');
  const presets = [
    { label: 'This year', from: year + '-01-01', to: year + '-12-31' },
    { label: 'Last year', from: year - 1 + '-01-01', to: year - 1 + '-12-31' },
    {
      label: 'This month',
      from: year + '-' + thisMonth + '-01',
      to: year + '-' + thisMonth + '-' + new Date(year, now.getMonth() + 1, 0).getDate(),
    },
  ];

  return (
    <FilterSheet
      title="Search filters"
      onDismiss={onDismiss}
      onClear={() => setDraft(emptyControls)}
      onApply={() => onApply(draft)}
    >
      <div className="search-filters">
        <SearchFilterFields
          filters={draft}
          lists={lists}
          onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
        />
        <label>
          <span>Apply call to</span>
          <select
            value={draft.basis ?? ''}
            onChange={(e) =>
              setDraft({ ...draft, basis: (e.target.value as SearchControls['basis']) || undefined })
            }
          >
            <option value="">Overall and experiences</option>
            <option value="visit">This experience</option>
            <option value="overall">Overall call</option>
          </select>
        </label>
        <label>
          <span>Location</span>
          <input
            maxLength={120}
            value={draft.location ?? ''}
            onChange={(e) => setDraft({ ...draft, location: e.target.value || undefined })}
            placeholder="City or neighborhood"
          />
        </label>
        <div className="journal-period" role="group" aria-label="Date range">
          {presets.map(({ label, from, to }) => {
            const selected = draft.from === from && draft.to === to;
            return (
              <button
                type="button"
                className="button button-outline"
                key={label}
                aria-pressed={selected}
                onClick={() =>
                  setDraft({ ...draft, from: selected ? undefined : from, to: selected ? undefined : to })
                }
              >
                {label}
              </button>
            );
          })}
        </div>
        <label>
          <span>From</span>
          <input
            type="date"
            value={draft.from ?? ''}
            max={draft.to}
            onChange={(e) => setDraft({ ...draft, from: e.target.value || undefined })}
          />
        </label>
        <label>
          <span>Through</span>
          <input
            type="date"
            value={draft.to ?? ''}
            min={draft.from}
            onChange={(e) => setDraft({ ...draft, to: e.target.value || undefined })}
          />
        </label>
      </div>
      {collectionsFailed && (
        <p className="form-error" role="alert">
          Collections couldn’t load.{' '}
          <button type="button" onClick={retryCollections}>
            Try again
          </button>
        </p>
      )}
    </FilterSheet>
  );
}

function searchMatchPattern(term: string) {
  const words = term
    .split(/\s+/u)
    .filter(Boolean)
    .sort((first, second) => second.length - first.length);
  const literalWords = words.map((word) => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'));
  return literalWords.length ? new RegExp('(' + literalWords.join('|') + ')', 'giu') : null;
}

function highlightMatch(text: string, pattern: RegExp | null) {
  return pattern
    ? text.split(pattern).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))
    : text;
}

function SearchGroup({
  label,
  results,
  matchPattern,
  listsById,
  onOpen,
}: {
  onOpen: ReturnType<typeof useReturnFocus>;
  label: string;
  results: SearchResult[];
  matchPattern: RegExp | null;
  listsById: Map<string, ListSummary>;
}) {
  return (
    <section aria-label={label}>
      {results.map((result) => {
        const source = {
          name: result.listName,
          list: listsById.get(result.listId),
          unfiled: result.kind === 'inbox',
        };
        const photo = result.hasPhoto
          ? result.visitId
            ? '/api/inbox-visits/' + result.visitId + '/photo'
            : '/api/' +
              (result.kind === 'inbox' ? 'inbox' : result.kind === 'item' ? 'items' : 'logs') +
              '/' +
              result.id +
              '/photo'
          : null;
        const subtitle = [result.date && formatDate(result.date), result.location]
          .filter(Boolean)
          .join(' · ');
        const excerpt =
          result.date && result.kind === 'log'
            ? result.detail.slice(result.date.length).replace(/^ · /, '')
            : result.detail;
        const detail = result.matches?.detail ?? (result.matches?.note ? '' : excerpt);
        const callExplainsType = result.decision && (result.kind === 'item' || result.visitReaction);
        const kind = callExplainsType
          ? null
          : result.kind === 'list'
            ? 'Collection'
            : result.kind === 'item'
              ? 'Item'
              : result.kind === 'log' || result.visitReaction || result.visitId
                ? 'Experience'
                : null;
        return (
          <Link
            className="discovery-result"
            id={`search-${resultKey(result)}`}
            key={resultKey(result)}
            onClick={onOpen}
            state={result.kind === 'list' ? undefined : { returnToJournal: true }}
            to={
              result.kind === 'inbox'
                ? result.visitReaction || result.visitId
                  ? inboxVisitHref(result.id, result.visitId ?? result.id)
                  : recordHref(null, 'inbox', result.id)
                : result.kind === 'list'
                  ? `/lists/${result.listId}`
                  : recordHref(result.listId, result.kind, result.id)
            }
          >
            {photo ? (
              <img className="journal-thumb" src={photo} alt="" loading="lazy" />
            ) : (
              <DiscoveryArtwork {...source} archived={result.listArchived} />
            )}
            <span>
              {subtitle && <small className="rv-place">{highlightMatch(subtitle, matchPattern)}</small>}
              <strong>{highlightMatch(result.title, matchPattern)}</strong>
              {(detail || result.matches?.note) && (
                <span className="discovery-excerpt">
                  {highlightMatch(detail, matchPattern)}
                  {detail && result.matches?.note && ' · '}
                  {result.matches?.note && <span>{highlightMatch(result.matches.note, matchPattern)}</span>}
                </span>
              )}
              {(result.decision || result.wantToTry) && (
                <span className="search-result-opinions">
                  {result.decision && <CallBadge value={result.decision} />}
                  {result.decision && (
                    <span className="search-result-status">
                      {result.visitReaction ? 'This experience' : 'Overall call'}
                    </span>
                  )}
                  {result.wantToTry && (
                    <span className="choice-plan">
                      <BookmarkSimple size={18} aria-hidden="true" />
                      Want to try
                    </span>
                  )}
                </span>
              )}
            </span>
            <span className="discovery-context">
              {result.kind !== 'list' && <DiscoverySource {...source} />}
              {kind && <span>{kind}</span>}
              {result.listArchived && <span className="discovery-archived">ARCHIVED</span>}
            </span>
            <ArrowRight size={19} aria-hidden="true" />
          </Link>
        );
      })}
    </section>
  );
}
