import { ArrowRight, ArrowUpRight, BookmarkSimple, SlidersHorizontal, X } from '@phosphor-icons/react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { ArchiveIllustration } from '../components/ArchiveIllustration';
import { CallBadge, CallFace } from '../components/PersonalCall';
import { RecallHeading, RecallSearch } from '../components/RecallControls';
import { RecallCover } from '../components/RecallCover';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { usePageTitle } from '../hooks/usePageTitle';
import { decisionLabel, personalCalls } from '../shared/decisions';
import {
  isSavedMemory,
  memoryFilter,
  memoryPhotoHref,
  memorySourceHref,
  type MemoryFilter,
  type MemoryRecord,
} from '../shared/memories';
import type { ListSummary } from '../shared/models';
import { requestAddEntry } from '../shared/quick-entry';
import { retrospectivePeriod } from '../shared/retrospective';
import '../memory-journal.css';

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
const fullDate = dateFormat({ month: 'long', day: 'numeric', year: 'numeric' });
const monthYear = dateFormat({ month: 'long', year: 'numeric' });
const month = dateFormat({ month: 'short' });
const weekday = dateFormat({ weekday: 'short' });

function MemoryStatus({ record }: { record: MemoryRecord }) {
  if (record.kind === 'activity') return null;
  const saved = isSavedMemory(record);
  if (saved && record.wantToTry) {
    return (
      <span className="wh-plan">
        <BookmarkSimple size={17} aria-hidden="true" />
        Want to try
      </span>
    );
  }
  if (!record.reaction) return null;
  return (
    <span className="wh-call">
      <CallBadge value={record.reaction} />
      {!saved && <span>this time</span>}
    </span>
  );
}

function MemoryLink({
  record,
  list,
  onOpen,
  featured = false,
  grouped = false,
}: {
  record: MemoryRecord;
  list?: ListSummary;
  onOpen: ReturnType<typeof useReturnFocus>;
  featured?: boolean;
  grouped?: boolean;
}) {
  const [failedPhoto, setFailedPhoto] = useState(false);
  const photo = record.hasPhoto && !failedPhoto;
  const date = new Date(record.date);
  const dateText = fullDate.format(date);
  const saved = isSavedMemory(record);
  const source = (record.listName || 'Unfiled') + (list?.archived ? ' / archived' : '');
  const excerpt = [record.order, record.version, record.note].filter(Boolean).join(' · ');
  const details = [record.location, record.order, record.version].filter(Boolean).join(' · ');
  const status =
    record.kind === 'activity'
      ? ''
      : saved && record.wantToTry
        ? 'Want to try'
        : record.reaction && decisionLabel(record.reaction) + (saved ? '' : ' this time');
  const description = [
    saved ? 'First saved (UTC)' : record.kind === 'activity' ? 'Activity' : 'Visit',
    dateText,
    source,
    details,
    status,
    record.note,
  ]
    .filter(Boolean)
    .join(' · ');
  const title = (
    <strong>
      <Link
        className="recall-record-link"
        id={`memory-${record.kind}-${record.id}`}
        onClick={onOpen}
        state={{ returnToJournal: true }}
        to={memorySourceHref(record)}
        aria-description={description}
      >
        {record.title}
      </Link>
    </strong>
  );
  return (
    <div className={featured ? 'wh-feature' + (photo ? '' : ' wh-text-only') : 'wh-row'}>
      {!featured && (
        <time dateTime={record.date} aria-label={dateText}>
          <span>{(grouped ? weekday : month).format(date)}</span>
          {date.getUTCDate()}
        </time>
      )}
      {(photo || !featured) && (
        <span className={photo ? 'wh-frame wh-photo' : 'wh-frame'}>
          {photo ? (
            <img
              src={memoryPhotoHref(record)}
              alt={'Saved photo for ' + record.title}
              loading={featured ? 'eager' : 'lazy'}
              onError={() => setFailedPhoto(true)}
            />
          ) : (
            <RecallCover list={list} listId={record.listId} listName={record.listName} />
          )}
        </span>
      )}
      {featured ? (
        <span className="wh-caption">
          <span className="wh-date">
            <time dateTime={record.date}>{dateText}</time>
            <span>{source}</span>
          </span>
          {title}
          {details && <span className="wh-details">{details}</span>}
          {record.note && <span className="wh-note">{record.note}</span>}
          <MemoryStatus record={record} />
        </span>
      ) : (
        <>
          <span className="wh-copy">
            <span className="wh-source">
              {source}
              {record.location && ' · ' + record.location}
            </span>
            {title}
            {excerpt && <span className="wh-excerpt">{excerpt}</span>}
          </span>
          <MemoryStatus record={record} />
        </>
      )}
      <ArrowUpRight className="wh-link" size={featured ? 21 : 18} aria-hidden="true" />
    </div>
  );
}

function Timeline({
  entries,
  lists,
  highlight,
  onOpen,
}: {
  onOpen: ReturnType<typeof useReturnFocus>;
  entries: MemoryRecord[];
  lists: ListSummary[];
  highlight: boolean;
}) {
  const featured = highlight ? entries[0] : undefined;
  const sources = new Map(lists.map((list) => [list.id, list]));
  const groups = new Map<string, MemoryRecord[]>();
  for (const record of entries) {
    if (record === featured) continue;
    const name = featured ? 'Earlier' : monthYear.format(new Date(record.date));
    const group = groups.get(name);
    if (group) group.push(record);
    else groups.set(name, [record]);
  }
  return (
    <>
      {featured && (
        <MemoryLink
          key={featured.kind + featured.id}
          record={featured}
          onOpen={onOpen}
          featured
          list={sources.get(featured.listId ?? '')}
        />
      )}
      {[...groups].map(([name, rows]) => (
        <section className="wh-group" key={name}>
          <div className="wh-section">
            <h2>{name}</h2>
            {featured ? (
              <Link id="all-memories" onClick={onOpen} className="plain" to="/patterns/remember?mode=saved">
                All memories <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ) : (
              <span>
                {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
              </span>
            )}
          </div>
          <ol className="memory-timeline">
            {rows.map((record) => (
              <li key={record.kind + record.id}>
                <MemoryLink
                  record={record}
                  onOpen={onOpen}
                  grouped={!featured}
                  list={sources.get(record.listId ?? '')}
                />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}

function useTimeline(filter: MemoryFilter | undefined) {
  return useInfiniteQuery({
    queryKey: ['patterns', 'memories', filter],
    initialPageParam: 0,
    enabled: !!filter,
    queryFn: ({ pageParam, signal }) => api.memories({ ...filter!, offset: pageParam }, signal),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });
}

export function MemoryPage({ embedded = false }: { embedded?: boolean }) {
  usePageTitle(embedded ? 'Look back' : 'Memories');
  const [params, setParams] = useSearchParams();
  const search = useRef<HTMLInputElement>(null);
  const savedMode = useRef<HTMLButtonElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const raw = Object.fromEntries(params);
  const parsed = memoryFilter.safeParse(raw);

  const archivedIncluded = raw.archived === '1';
  const filters = [
    raw.list,
    raw.from,
    raw.to,
    archivedIncluded,
    raw.type,
    raw.label,
    raw.brand?.trim(),
    raw.call,
    raw.want,
    raw.id,
    raw.experiences,
    raw.pick,
  ].filter(Boolean).length;
  const [showOptions, setShowOptions] = useState(() => filters > 0 || !parsed.success);
  const filtered = Boolean(filters || raw.q?.trim());
  const lists = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  const archived = useQuery({
    queryKey: ['lists', 'archived'],
    queryFn: api.archivedLists,
    enabled: archivedIncluded,
  });
  const filter = parsed.data;
  const chosenCall = personalCalls.find(({ value }) => value === raw.call);
  const primary = useTimeline(filter);
  // Only the default, unfiltered landing can switch modes on the reader's behalf.
  const autoSaved =
    embedded &&
    !params.has('mode') &&
    !filtered &&
    !raw.rediscover &&
    !raw.offset &&
    primary.isSuccess &&
    primary.data.pages[0].total === 0;
  const fallback = useTimeline(autoSaved && filter ? { ...filter, mode: 'saved' } : undefined);
  const records = autoSaved ? fallback : primary;
  const saved = autoSaved || raw.mode === 'saved';
  const rememberOpener = useReturnFocus(!records.isPending, undefined, 'memory-filters');
  const choices = [...(lists.data?.lists ?? []), ...(archivedIncluded ? (archived.data?.lists ?? []) : [])];
  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.delete('offset');
    if (autoSaved) next.set('mode', 'saved');
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  }
  function clearFilters(keepSearch = false) {
    const next = new URLSearchParams({ mode: saved ? 'saved' : 'visits' });
    if (keepSearch && raw.q) next.set('q', raw.q);
    setParams(next, { replace: true });
    if (!keepSearch) search.current?.focus();
  }
  const data = filter && records.data;
  const entries = data?.pages.flatMap((page) => page.records) ?? [];
  const count = data?.pages[0].total;
  const featured = embedded && !saved && !filtered && entries.length > 0;
  const journal = (
    <section className={embedded ? 'wh wh-look memory-page' : 'wh'} aria-label="Memories">
      <div className="wh-tools">
        <div role="group" aria-label="Memory type" className="wh-switch">
          <button aria-pressed={!saved} onClick={() => saved && update({ mode: 'visits', call: '' })}>
            Experiences
          </button>
          <button
            ref={savedMode}
            aria-pressed={saved}
            onClick={() => !saved && update({ mode: 'saved', call: '' })}
          >
            Saved things
          </button>
        </div>
        <div className="wh-search">
          <RecallSearch
            ref={search}
            value={raw.q ?? ''}
            maxLength={120}
            onChange={(q) => update({ q })}
            label="Find a name, place or note"
            placeholder="Name, place or note"
          />
          <button
            id="memory-filters"
            ref={filterButton}
            className="outline wh-filters"
            aria-expanded={showOptions}
            onClick={() => setShowOptions(!showOptions)}
          >
            <SlidersHorizontal size={19} aria-hidden="true" />
            <span>Filters</span>
            {filters > 0 && ' · ' + filters}
          </button>
        </div>
      </div>
      {showOptions && (
        <div className="wh-options">
          <label>
            Collection
            <select value={raw.list ?? ''} onChange={(e) => update({ list: e.target.value })}>
              <option value="">All lists</option>
              <option value="inbox">Unfiled</option>
              {raw.list && raw.list !== 'inbox' && !choices.some((list) => list.id === raw.list) && (
                <option value={raw.list}>Selected list</option>
              )}
              {choices.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                  {list.archived ? ' / archived' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={raw.from ?? ''} onChange={(e) => update({ from: e.target.value })} />
          </label>
          <label>
            Through
            <input type="date" value={raw.to ?? ''} onChange={(e) => update({ to: e.target.value })} />
          </label>
          <label>
            Brand or maker
            <input
              maxLength={240}
              value={raw.brand ?? ''}
              onChange={(e) => update({ brand: e.target.value })}
            />
          </label>
          <div className="wh-reactions" role="group" aria-label={saved ? 'Overall call' : 'Visit reaction'}>
            <span>{saved ? 'Overall call' : 'Visit reaction'}</span>
            {personalCalls.map(({ value, label }) => (
              <button
                type="button"
                key={value}
                aria-pressed={raw.call === value}
                onClick={() => update({ call: raw.call === value ? '' : value })}
              >
                <CallFace value={value} /> {label}
              </button>
            ))}
          </div>
          <div className="wh-presets">
            <label>
              <input
                type="checkbox"
                checked={archivedIncluded}
                onChange={(e) => update({ archived: e.target.checked ? '1' : '', list: '' })}
              />{' '}
              Include archived lists
            </label>
            {(['month', 'last-month', 'year'] as const).map((period, index) => (
              <button className="plain" key={period} onClick={() => update(retrospectivePeriod(period))}>
                {['This month', 'Last month', 'This year'][index]}
              </button>
            ))}
            <button className="plain" onClick={() => clearFilters(true)}>
              Clear filters
            </button>
            <button
              className="outline"
              onClick={() => {
                setShowOptions(false);
                filterButton.current?.focus();
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}
      {(filter?.type || filter?.label || filter?.brand) && (
        <p className="wh-support">
          Supporting records for {filter.type || filter.label || filter.brand}.
          {!chosenCall && ' All reactions, including no reaction, are included.'}
        </p>
      )}
      {chosenCall && !showOptions && (
        <button
          type="button"
          className="wh-remove-call"
          onClick={() => {
            update({ call: '' });
            filterButton.current?.focus();
          }}
          aria-label={'Remove ' + chosenCall.label + ' filter'}
        >
          <CallFace value={chosenCall.value} />
          {saved ? 'Overall call' : 'Visit reaction'} · {chosenCall.label} <X size={16} aria-hidden />
        </button>
      )}
      {!filter && (
        <p role="alert">
          {raw.from || raw.to
            ? 'Choose valid dates. The end must be on or after the start.'
            : 'Check your search and filters.'}
          <button className="plain" onClick={() => clearFilters()}>
            Clear all
          </button>
        </p>
      )}
      {(lists.isError || (archivedIncluded && archived.isError)) && (
        <p role="alert">
          Some lists couldn’t load.{' '}
          <button
            className="plain"
            onClick={() => {
              void lists.refetch();
              if (archivedIncluded) void archived.refetch();
            }}
          >
            Try again
          </button>
        </p>
      )}
      {records.isPending && filter && <p role="status">Finding your records…</p>}
      {filter && records.isError && !records.isFetchNextPageError && (
        <p role="alert">
          Couldn’t load these memories.{' '}
          <button className="outline" onClick={() => void records.refetch()}>
            Try again
          </button>
        </p>
      )}
      {count !== undefined && !featured && (
        <div className="wh-info">
          <span role="status">
            {autoSaved && count > 0 ? (
              <span className="switch-hint">
                <b>
                  {count} saved {count === 1 ? 'thing' : 'things'}
                </b>{' '}
                · No dated experiences yet
              </span>
            ) : (
              <>
                {count}{' '}
                {saved ? (count === 1 ? 'item' : 'items') : count === 1 ? 'experience' : 'experiences'} ·{' '}
                {saved ? 'By date first saved (UTC)' : 'By date of visit'}
              </>
            )}
          </span>
          {filtered && (
            <button className="plain" onClick={() => clearFilters()}>
              Clear all <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      <Timeline entries={entries} lists={choices} highlight={featured} onOpen={rememberOpener} />
      {data && records.isFetchNextPageError && <p role="alert">Couldn’t load older records.</p>}
      {data && records.hasNextPage && (
        <button
          className="outline wh-older"
          disabled={records.isFetchingNextPage}
          onClick={() => void records.fetchNextPage()}
        >
          {records.isFetchingNextPage
            ? 'Loading…'
            : records.isFetchNextPageError
              ? 'Try again'
              : 'Show older records'}
        </button>
      )}
      {data && !entries.length && (
        <div className="wh-empty">
          <ArchiveIllustration kind={filtered ? 'search' : 'memories'} />
          <h2>{filtered ? 'No matches.' : saved ? 'Nothing saved yet.' : 'No dated experiences yet.'}</h2>
          <button
            className="outline"
            type="button"
            onClick={() => {
              if (filtered) clearFilters();
              else if (!saved) {
                update({ mode: 'saved' });
                savedMode.current?.focus();
              } else requestAddEntry({ listId: 'inbox' });
            }}
          >
            {filtered ? 'Clear search and filters' : saved ? 'Add a name' : 'See saved things'}
          </button>
        </div>
      )}
    </section>
  );
  if (embedded) return journal;
  return (
    <main className="recall-page memory-page">
      <RecallHeading title="Memories" back />
      {journal}
    </main>
  );
}
