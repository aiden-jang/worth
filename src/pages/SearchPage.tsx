import { recordHref } from '../shared/record-links';
import { usePageTitle } from '../hooks/usePageTitle';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { MagnifyingGlass, ArrowUpRight, X } from '@phosphor-icons/react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { CabinetEmptyState } from '../components/CabinetEmptyState';
import { ArchiveIllustration } from '../components/ArchiveIllustration';
import type { SearchResult } from '../shared/models';
import { searchFilter, type SearchFilter, type SearchScope } from '../shared/search';
import { CallBadge } from '../components/PersonalCall';
import { personalCalls } from '../shared/decisions';

const resultKey = (result: SearchResult) => `${result.kind}-${result.id}`;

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
  const input = useRef<HTMLInputElement>(null);
  const resultSection = useRef<HTMLElement>(null);
  const allScope = useRef<HTMLButtonElement>(null);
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
  const visibleGroups =
    scope === 'exercises'
      ? [{ scope: 'exercises', label: 'Exercises', results: exercises }]
      : scope === 'all'
        ? groups
        : groups.filter((group) => group.scope === scope);
  const visibleCount = visibleGroups.reduce((total, group) => total + group.results.length, 0);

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
      <div className="global-search">
        <MagnifyingGlass size={26} />
        <label className="sr-only" htmlFor="archive-search">
          Search all lists
        </label>
        <input
          id="archive-search"
          ref={input}
          autoFocus={!hasFilters}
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
            <X size={18} />
          </button>
        )}
      </div>
      <div className="search-filters" role="group" aria-label="Filter by collection, tried status or call">
        <label>
          <span className="sr-only">Collection</span>
          <select value={list} onChange={(event) => updateSearch({ list: event.target.value, scope: 'all' })}>
            <option value="">All collections</option>
            <option value="inbox">Unfiled</option>
            {list && list !== 'inbox' && !collections.data?.lists.some(({ id }) => id === list) && (
              <option value={list}>Selected collection</option>
            )}
            {collections.data?.lists
              .filter(({ kind }) => kind === 'collection')
              .map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Tried status</span>
          <select
            value={status}
            onChange={(event) =>
              updateSearch({ status: event.target.value as SearchFilter['status'], scope: 'all' })
            }
          >
            <option value="all">All saved</option>
            <option value="tried">Tried</option>
            <option value="want">Want to try</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Personal call</span>
          <select
            value={call}
            onChange={(event) =>
              updateSearch({ call: event.target.value as SearchFilter['call'], scope: 'all' })
            }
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
        {hasFilters && (
          <button
            className="button button-outline"
            type="button"
            onClick={() => {
              updateSearch({ scope: 'all', list: '', status: 'all', call: '' });
              input.current?.focus();
            }}
          >
            Clear filters
          </button>
        )}
      </div>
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
          description="Enter two or more characters, or choose a filter."
        />
      ) : (
        <section ref={resultSection} className="search-results" data-query={term} data-scope={scopeKey}>
          <div className="search-results-head">
            <p className="overline" role="status">
              {results.isPending
                ? 'Searching…'
                : `${results.hasNextPage ? 'SHOWING ' : ''}${visibleCount} ${visibleCount === 1 ? 'RESULT' : 'RESULTS'}`}
            </p>
            <div className="search-scope" role="group" aria-label="Filter search results">
              {(
                [
                  ['all', 'All'],
                  ['lists', 'Lists'],
                  ['inbox', 'Unfiled'],
                  ['items', 'Items'],
                  ['logs', 'Logs'],
                  ['exercises', 'Exercises'],
                ] as const
              ).map(([nextScope, label]) => (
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
            visibleGroups.map((group) =>
              group.results.length ? (
                <SearchGroup key={group.scope} label={group.label} results={group.results} />
              ) : null,
            )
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
                    allScope.current?.focus();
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

function SearchGroup({ label, results }: { label: string; results: SearchResult[] }) {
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
            <strong>{result.title}</strong>
            <small>
              {result.kind === 'list'
                ? 'Collection'
                : result.kind === 'inbox'
                  ? 'Unfiled'
                  : result.kind === 'item'
                    ? result.listName
                    : `${result.listName} · ${result.itemId ? 'Visit' : 'Activity'}`}
              {result.listArchived && ' · ARCHIVED'}
            </small>
            {result.detail && <em>{result.detail}</em>}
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
