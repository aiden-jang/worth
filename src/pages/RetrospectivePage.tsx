import { ArrowUpRight, ArrowsClockwise, CaretDown, SlidersHorizontal } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { CabinetEmptyState } from '../components/CabinetEmptyState';
import { RecallHeading } from '../components/RecallControls';
import { RecallCover } from '../components/RecallCover';
import { recordHref } from '../shared/record-links';
import type { ListSummary } from '../shared/models';
import { useConnection } from '../hooks/useConnection';
import { useDraft } from '../hooks/useDraft';
import { usePageTitle } from '../hooks/usePageTitle';
import {
  localRetrospectiveFilter,
  retrospectiveDraft,
  retrospectivePeriod,
  type Retrospective,
  type RetrospectiveDraft,
  type RetrospectiveFilter,
  type RetrospectiveRecord,
} from '../shared/retrospective';
import '../retrospective.css';

export function RetrospectivePage() {
  usePageTitle('Period summary');
  const online = useConnection();
  const draft = useDraft<RetrospectiveDraft>(
    'retrospective',
    { ...retrospectivePeriod('month'), listId: '', includeArchived: false, notes: false },
    (value): value is RetrospectiveDraft => retrospectiveDraft.safeParse(value).success,
  );
  const form = draft.form;
  const [applied, setApplied] = useState<{ filter: RetrospectiveFilter; zone: string } | null>(null),
    [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const editor = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (editing) editor.current?.querySelector('button')?.focus();
  }, [editing]);
  const results = useRef<HTMLElement>(null),
    focusResults = useRef(false);
  const current = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  const archived = useQuery({
    queryKey: ['lists', 'archived'],
    queryFn: api.archivedLists,
    enabled: form.includeArchived,
  });
  const activeLists = current.data?.lists ?? [];
  const allLists = [...activeLists, ...(archived.data?.lists ?? [])];
  const lists = form.includeArchived ? allLists : activeLists;
  const scopeReady =
    current.isSuccess &&
    (!form.includeArchived || archived.isSuccess) &&
    (!form.listId || lists.some((list) => list.id === form.listId));
  const query = useQuery({
    queryKey: ['retrospective', applied?.filter],
    queryFn: ({ signal }) => api.retrospective(applied!.filter, signal),
    enabled: !!applied,
  });
  useEffect(() => {
    if (focusResults.current && query.data && !query.isFetching) {
      focusResults.current = false;
      results.current?.focus({ preventScroll: true });
      results.current?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
  }, [query.dataUpdatedAt, query.data, query.isFetching]);
  let changed = false;
  if (applied) {
    try {
      changed = JSON.stringify(applied.filter) !== JSON.stringify(localRetrospectiveFilter(form));
    } catch {
      changed = true;
    }
  }
  function edit(patch: Partial<RetrospectiveDraft>) {
    draft.setForm({ ...form, ...patch });
    setError('');
  }
  function showPeriod() {
    try {
      const filter = localRetrospectiveFilter(form);
      if (!scopeReady) {
        setError('Choose an available collection or all collections and Unfiled.');
        return;
      }
      setEditing(false);
      focusResults.current = true;
      if (applied && JSON.stringify(applied.filter) === JSON.stringify(filter)) void query.refetch();
      setApplied({ filter, zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setError('');
    } catch {
      setError('Choose real start/end dates for a period of one to 366 days.');
    }
  }

  const data = query.data;
  const open = !data || editing;
  const toggleEditor = () => setEditing(!editing);
  return (
    <main className="recall-page retrospective-page">
      <RecallHeading title="Period summary" back />
      <div className="tm tm-period">
        {data && applied && (
          <PeriodTotals data={data} lists={allLists} open={open} onEdit={toggleEditor} ref={results} />
        )}
        {open && (
          <form
            className="tm-form"
            ref={editor}
            id="period-editor"
            aria-label="Retrospective period"
            onSubmit={(event) => {
              event.preventDefault();
              showPeriod();
            }}
          >
            <div className="tm-presets">
              {(
                [
                  ['month', 'This month'],
                  ['last-month', 'Last month'],
                  ['year', 'This year'],
                ] as const
              ).map(([key, label]) => {
                const dates = retrospectivePeriod(key);
                return (
                  <button
                    type="button"
                    className="outline"
                    key={key}
                    aria-pressed={form.from === dates.from && form.to === dates.to}
                    onClick={() => edit(dates)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <label>
              From
              <input
                type="date"
                required
                value={form.from}
                onChange={(event) => edit({ from: event.target.value })}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                required
                value={form.to}
                onChange={(event) => edit({ to: event.target.value })}
              />
            </label>
            <label>
              Collection
              <select value={form.listId} onChange={(event) => edit({ listId: event.target.value })}>
                <option value="">All collections and Unfiled</option>
                {form.listId && !lists.some((list) => list.id === form.listId) && (
                  <option value={form.listId}>Unavailable collection — choose another</option>
                )}
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                    {list.archived ? ' · Archived' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="tm-check">
              <input
                type="checkbox"
                checked={form.includeArchived}
                onChange={(event) => edit({ includeArchived: event.target.checked })}
              />
              Include archived collections
            </label>
            {(current.isError || (form.includeArchived && archived.isError)) && (
              <p role="alert">
                Couldn’t read your collections.{' '}
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    void current.refetch();
                    if (form.includeArchived) void archived.refetch();
                  }}
                >
                  Retry collections
                </button>
              </p>
            )}

            <button type="submit" className="primary" disabled={!scopeReady || !online}>
              Show this period
            </button>
            <p>
              Choose up to 366 days. Saved dates use this device’s time zone. Logs use the dates you entered.
            </p>
            {!data && <p>This private recap shows records you still have. Nothing is changed or shared.</p>}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </form>
        )}
        {changed && <p role="status">These controls changed. Show this period to update the recap.</p>}
        {draft.status && (
          <p
            role="status"
            className={open || draft.status.includes('could not') ? 'draft-status' : 'sr-only'}
          >
            {draft.status}
          </p>
        )}
        {!online && (
          <p role="status" className="error-banner">
            You’re offline. A loaded recap may be out of date. Reconnect to read or refresh a period.
          </p>
        )}
        {applied && query.isPending && <p role="status">Reading this period…</p>}
        {query.isError && (
          <p role="alert" className="error-banner">
            {query.error.message} {data && 'Loaded results may be out of date.'}{' '}
            <button className="outline" disabled={!online} onClick={() => void query.refetch()}>
              Try this period again
            </button>
          </p>
        )}

        {data && applied && (
          <>
            <div className="tm-config">
              <button
                className="plain"
                aria-expanded={open}
                aria-controls={open ? 'period-editor' : undefined}
                onClick={toggleEditor}
              >
                <SlidersHorizontal size={18} aria-hidden />
                Edit period
              </button>
              <button
                className="tm-icon"
                title="Refresh this period"
                aria-label="Refresh this period"
                disabled={!online || query.isFetching}
                onClick={() => void query.refetch()}
              >
                <ArrowsClockwise size={19} aria-hidden />
              </button>
              {query.isFetching && (
                <span className="sr-only" role="status">
                  Refreshing…
                </span>
              )}
              <label className="tm-check">
                <input
                  type="checkbox"
                  checked={form.notes}
                  onChange={(event) => edit({ notes: event.target.checked })}
                />
                Show private notes
              </label>
            </div>
            {!data.counts.kept && !data.counts.revisits && !data.counts.activity ? (
              <CabinetEmptyState
                title="A quiet page."
                description="No saved records match these dates and collections. Try another period."
              />
            ) : (
              <RecordGroups
                key={JSON.stringify(applied.filter)}
                data={data}
                notes={form.notes}
                timeZone={applied.zone}
              />
            )}
            <details className="tm-help">
              <summary>
                What’s included <CaretDown size={14} aria-hidden />
              </summary>
              <p>
                This private recap shows records you still have. Kept counts finds by save date. Revisits
                count dated collection visits. Activity logs use the dates you entered.
              </p>
              <p>
                Saved dates in {zoneName(applied.zone)}. Saving a find doesn’t tell us when you first tried
                it.
              </p>
              <p>
                Names and notes show what’s saved now. Merged finds count once. Trash is excluded. This recap
                doesn’t reconstruct earlier calls or ranks. Nothing is changed or shared.
              </p>
            </details>
          </>
        )}
      </div>
    </main>
  );
}

function dateRange({ from, to }: RetrospectiveFilter, month: 'short' | 'long') {
  const formatter = new Intl.DateTimeFormat(undefined, {
    month,
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const range = formatter.formatRange(new Date(from), new Date(to));
  return from.slice(0, 7) === to.slice(0, 7) ? range.replace(/\s*–\s*/g, '–') : range;
}

function PeriodTotals({
  data,
  lists,
  open,
  onEdit,
  ref,
}: {
  data: Retrospective;
  lists: ListSummary[];
  open: boolean;
  onEdit: () => void;
  ref: React.Ref<HTMLElement>;
}) {
  const { period, counts, kept, logs } = data;
  const byId = new Map(lists.map((list) => [list.id, list]));
  const covers = Array.from(new Set([...kept, ...logs].map((record) => record.listId)))
    .flatMap((id) => (id && byId.get(id)) || [])
    .slice(0, 3);
  const range = dateRange(period, 'long');
  return (
    <section className="tm-recap retro-results" ref={ref} tabIndex={-1} aria-label={range}>
      <div>
        <h2>
          <button
            aria-expanded={open}
            aria-controls={open ? 'period-editor' : undefined}
            aria-label={'Change dates and collection, ' + range}
            onClick={onEdit}
          >
            <span>{range}</span>
            <span>{dateRange(period, 'short')}</span>
            <CaretDown size={20} aria-hidden />
          </button>
        </h2>
        <p>
          {period.listId ? data.scopeName : 'All collections and Unfiled'}
          {period.includeArchived ? ' · Includes archived' : ''}
        </p>
      </div>
      {covers.length > 0 && (
        <div className="tm-prints" aria-hidden>
          {covers.map((list) => (
            <span key={list.id}>
              <RecallCover list={list} />
            </span>
          ))}
        </div>
      )}
      <section className="tm-totals" aria-label="Period totals">
        <span title="Finds saved in this period">
          <strong>{counts.kept}</strong>Kept
        </span>
        <span title="Dated collection visits">
          <strong>{counts.revisits}</strong>Revisits
        </span>
        <span title="Dated activity entries">
          <strong>{counts.activity}</strong>Activity logs
        </span>
      </section>
    </section>
  );
}

function RecordGroups({ data, notes, timeZone }: { data: Retrospective; notes: boolean; timeZone: string }) {
  const { counts, kept, logs } = data;
  const [active, setActive] = useState(kept.length ? 0 : 1);
  const groups = [
    { title: 'Newly kept', records: kept, total: counts.kept },
    { title: 'Visits & activity', records: logs, total: counts.revisits + counts.activity },
  ];
  return (
    <>
      <div className="tm-tabs" role="group" aria-label="Period records">
        {groups.map(({ title }, index) => (
          <button
            key={title}
            aria-pressed={active === index}
            aria-controls={'period-group-' + index}
            onClick={() => setActive(index)}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="tm-groups">
        {groups.map(({ title, records, total }, index) => (
          <section
            key={title}
            id={'period-group-' + index}
            aria-label={title}
            className={active === index ? 'tm-visible' : ''}
          >
            <h3>{title}</h3>
            {total > records.length && (
              <p>
                Showing the latest {records.length} of {total}. Narrow the period to see other records.
              </p>
            )}
            {!records.length ? (
              <p>No matching records in this group.</p>
            ) : (
              <ul>
                {records.map((record) => (
                  <li key={record.kind + record.id}>
                    <RecordRow record={record} notes={notes} timeZone={timeZone} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

function RecordRow({
  record,
  notes,
  timeZone,
}: {
  record: RetrospectiveRecord;
  notes: boolean;
  timeZone: string;
}) {
  const { kind, id, listId, happenedOn, createdAt } = record;
  const date = happenedOn ? new Date(happenedOn) : new Date(createdAt);
  const options = { month: 'short', day: 'numeric', timeZone: happenedOn ? 'UTC' : timeZone } as const;
  const fullDate = date.toLocaleDateString(undefined, { ...options, year: 'numeric' });
  return (
    <Link className="tm-row" to={recordHref(listId, kind === 'inbox' || kind === 'item' ? kind : 'log', id)}>
      <time
        className="meta"
        dateTime={happenedOn ?? date.toISOString()}
        title={fullDate}
        aria-label={fullDate}
      >
        {date.toLocaleDateString(undefined, options)}
      </time>
      <span>
        <strong>{record.title}</strong>
        <small>
          {(kind === 'visit' || kind === 'activity') && (
            <>
              <i aria-hidden className={'tm-mark ' + kind} />
              {kind === 'visit' ? 'Visit' : 'Activity'} ·{' '}
            </>
          )}
          {kind === 'inbox' ? 'Unfiled' : record.listName}
          {record.archived ? ' · Archived' : ''}
        </small>
        {notes && record.note && <span className="tm-note">{record.note}</span>}
      </span>
      <ArrowUpRight size={17} aria-hidden />
    </Link>
  );
}

function zoneName(zone: string) {
  try {
    return (
      new Intl.DateTimeFormat(undefined, { timeZone: zone, timeZoneName: 'longGeneric' })
        .formatToParts(new Date())
        .find((part) => part.type === 'timeZoneName')?.value ?? zone.replaceAll('_', ' ')
    );
  } catch {
    return zone.replaceAll('_', ' ');
  }
}
