import { recordHref } from '../shared/record-links';
import { useModalDialog } from '../hooks/useModalDialog';
import { usePageTitle } from '../hooks/usePageTitle';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { MagnifyingGlass, ArrowUpRight, SlidersHorizontal, X } from '@phosphor-icons/react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { CabinetEmptyState } from '../components/CabinetEmptyState';
import { ArchiveIllustration } from '../components/ArchiveIllustration';
import type { ListSummary, SearchResult } from '../shared/models';
import { searchFilter, type SearchFilter, type SearchScope } from '../shared/search';
import { CallBadge } from '../components/PersonalCall';
import { personalCalls } from '../shared/decisions';

const resultKey = (result: SearchResult) => `${result.kind}-${result.id}`;
type SearchControls = Pick<SearchFilter, 'list' | 'status' | 'call' | 'scope'>;
const emptyControls: SearchControls = { list: '', status: 'all', call: '', scope: 'all' };
const searchScopes = [
  ['all', 'All'],
  ['lists', 'Lists'],
  ['inbox', 'Unfiled'],
  ['items', 'Items'],
  ['logs', 'Logs'],
  ['exercises', 'Exercises'],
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
  const hasFilters = Boolean(list || call || status !== 'all');
  const scopeKey = JSON.stringify([scope, list, status, call]);
  const collections = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  const [query, setQuery] = useState(routeQuery);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const resultSection = useRef<HTMLElement>(null);
  const allScope = useRef<HTMLButtonElement>(null);
  const activeChips: ({ key: keyof SearchControls; label: string } | '' | false)[] = [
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
    queryKey: ['search', term, scopeKey],
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => api.search(term, signal, { ...filters, offset: pageParam }),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    enabled: canSearch,
  });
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
    { scope: 'lists', label: 'Lists', results: listResults },
    { scope: 'items', label: 'Items', results: itemResults },
    { scope: 'logs', label: 'Logs', results: logResults },
  ];
  const exercises = logResults.filter((result) => result.exercise);
  const visibleGroups = (
    scope === 'exercises'
      ? [{ scope: 'exercises', label: 'Exercises', results: exercises }]
      : scope === 'all'
        ? groups
        : groups.filter((group) => group.scope === scope)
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
    setParams(next, { replace: true });
  }
  async function showMore() {
    const shown = new Set(entries.map(resultKey));
    const next = await results.fetchNextPage();
    if (next.isError) return;
    const first = next.data?.pages.at(-1)?.results.find((result) => !shown.has(resultKey(result)));
    if (!first) return;
    requestAnimationFrame(() => {
      const section = resultSection.current;
      if (
        section?.dataset.query !== term ||
        section.dataset.scope !== scopeKey ||
        input.current?.value.trim() !== term
      )
        return;
      document.getElementById(`search-${resultKey(first)}`)?.focus();
    });
  }
  return (
    <main className="light-page search-page page-width">
      <header className="page-head">
        <div>
          <h1>Find that thing.</h1>
          <p>Search names, notes and details across your archive.</p>
        </div>
      </header>
      <div className="search-query-row">
        <div className="global-search">
          <MagnifyingGlass size={26} aria-hidden="true" />
          <label className="sr-only" htmlFor="archive-search">
            Search all lists
          </label>
          <input
            id="archive-search"
            ref={input}
            autoFocus={!hasFilters && scope === 'all'}
            placeholder="A name, a note, a detail…"
            maxLength={120}
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              updateSearch({}, next);
            }}
          />
          {query && (
            <button
              className="search-clear"
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                updateSearch({}, '');
                input.current?.focus();
              }}
            >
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
        <div className="search-filter-chips" role="group" aria-label="Active filters">
          {activeChips.map(
            (chip) =>
              chip && (
                <button
                  className="search-filter-chip"
                  key={chip.key}
                  type="button"
                  aria-label={`Remove ${chip.label} filter`}
                  onClick={(event) => {
                    const button = event.currentTarget;
                    const next =
                      button.nextElementSibling ?? button.previousElementSibling ?? filterButton.current;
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
        </div>
      )}
      <div
        className="search-filters search-desktop-filters"
        role="group"
        aria-label="Filter by collection, tried status or call"
      >
        <SearchFilterFields
          filters={filters}
          lists={collections.data?.lists}
          onChange={(patch) => updateSearch({ ...patch, scope: 'all' })}
        />
        {hasFilters && (
          <button
            className="button button-outline"
            type="button"
            onClick={() => {
              updateSearch(emptyControls);
              input.current?.focus();
            }}
          >
            Clear filters
          </button>
        )}
      </div>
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
        <CabinetEmptyState
          art={<ArchiveIllustration kind="search" />}
          title="Somewhere in here."
          description={
            scope === 'all'
              ? 'Enter two or more characters, or choose a filter.'
              : 'Enter two or more characters to search this result type.'
          }
        />
      ) : (
        <section
          ref={resultSection}
          className={visibleGroups.length === 1 ? 'search-results search-results-single' : 'search-results'}
          data-query={term}
          data-scope={scopeKey}
        >
          <div className="search-results-head">
            <p className="overline" role="status">
              {results.isPending
                ? 'Searching…'
                : `${results.hasNextPage ? 'SHOWING ' : ''}${visibleCount} ${visibleCount === 1 ? 'RESULT' : 'RESULTS'}`}
            </p>
            <div className="search-scope" role="group" aria-label="Filter search results">
              {searchScopes.map(([nextScope, label]) => (
                <button
                  ref={nextScope === 'all' ? allScope : undefined}
                  key={nextScope}
                  type="button"
                  className={scope === nextScope ? 'active' : undefined}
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
                    const target = filterButton.current?.getClientRects().length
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
  inSheet = false,
  onChange,
}: {
  filters: SearchControls;
  lists: ListSummary[] | undefined;
  inSheet?: boolean;
  onChange: (patch: Partial<SearchControls>) => void;
}) {
  return (
    <>
      <label>
        <span className={inSheet ? undefined : 'sr-only'}>Collection</span>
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
        <span className={inSheet ? undefined : 'sr-only'}>Tried status</span>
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
        <span className={inSheet ? undefined : 'sr-only'}>{inSheet ? 'Your call' : 'Personal call'}</span>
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
      {inSheet && (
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
      )}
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
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(initialFilters);
  useModalDialog(dialog);

  return (
    <dialog
      className="search-filter-sheet"
      ref={dialog}
      aria-labelledby="search-filter-title"
      onClose={() => {
        if (!dialog.current?.open) onDismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onApply(draft);
        }}
      >
        <header className="dialog-head">
          <h2 id="search-filter-title">Search filters</h2>
          <button
            className="icon-button"
            type="button"
            aria-label="Close filters"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        <div className="search-filters">
          <SearchFilterFields
            filters={draft}
            lists={lists}
            inSheet
            onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
          />
        </div>
        {collectionsFailed && (
          <p className="form-error" role="alert">
            Collections couldn’t load.{' '}
            <button type="button" onClick={retryCollections}>
              Try again
            </button>
          </p>
        )}
        <footer>
          <button className="button button-outline" type="button" onClick={() => setDraft(emptyControls)}>
            Clear all
          </button>
          <button className="button button-accent" type="submit">
            Show results
          </button>
        </footer>
      </form>
    </dialog>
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
}: {
  label: string;
  results: SearchResult[];
  matchPattern: RegExp | null;
}) {
  return (
    <section className="search-group" aria-label={label}>
      <p>{label}</p>
      {results.map((result) => (
        <Link
          id={`search-${resultKey(result)}`}
          key={resultKey(result)}
          to={
            result.kind === 'inbox'
              ? recordHref(null, 'inbox', result.id)
              : result.kind === 'list'
                ? `/lists/${result.listId}`
                : recordHref(result.listId, result.kind, result.id)
          }
        >
          <span>
            <strong>{highlightMatch(result.title, matchPattern)}</strong>
            <small>
              {result.kind === 'list'
                ? 'Collection'
                : result.kind === 'inbox'
                  ? 'Unfiled'
                  : result.kind === 'item'
                    ? result.listName
                    : `${result.listName} · ${result.itemId ? 'Visit' : 'Activity'}`}
              {result.listArchived && ' · ARCHIVED'}
              {result.matches?.detail && <> · {highlightMatch(result.matches.detail, matchPattern)}</>}
            </small>
            {result.matches?.note ? (
              <em>“{highlightMatch(result.matches.note, matchPattern)}”</em>
            ) : !result.matches?.detail && result.detail ? (
              <em>{highlightMatch(result.detail, matchPattern)}</em>
            ) : null}
          </span>
          {result.decision || result.wantToTry ? (
            <span className="search-result-opinions">
              {result.decision && <CallBadge value={result.decision} />}
              {result.visitReaction && <span className="search-result-status">This visit</span>}
              {result.wantToTry && <span className="search-result-status">Want to try</span>}
            </span>
          ) : (
            <ArrowUpRight size={20} aria-hidden="true" />
          )}
        </Link>
      ))}
    </section>
  );
}
