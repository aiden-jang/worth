import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ArrowsClockwise, CaretDown, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { api } from '../api';
import { RecallHeading } from '../components/RecallControls';
import { RecallCover } from '../components/RecallCover';
import { today } from '../format';
import { useConnection } from '../hooks/useConnection';
import { useDraft } from '../hooks/useDraft';
import { usePageTitle } from '../hooks/usePageTitle';
import {
  calendarDays,
  calendarFilter,
  calendarLabel,
  shiftCalendarMonth,
  type ActivityCalendar,
  type CalendarEntry,
  type CalendarFilter,
} from '../shared/activity-calendar';
import { recordHref } from '../shared/record-links';
import '../activity-calendar.css';

const categories = [
  ['planned', 'planned', 'planned'],
  ['visits', 'visit', 'visits'],
  ['activities', 'activity', 'activities'],
] as const;

function dateLabel(day: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
}

function MonthDays({ result, select }: { result: ActivityCalendar; select: (day: string) => void }) {
  const days = calendarDays(result.filter.month);
  const offset = new Date(`${days[0]}T00:00:00Z`).getUTCDay();
  const counts = new Map(result.days.map((row) => [row.day, row]));
  const current = today();
  return (
    <>
      <div className="tm-days">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((weekday) => (
          <span key={weekday} className="meta" aria-hidden="true">
            {weekday}
          </span>
        ))}
        {Array.from({ length: Math.ceil((days.length + offset) / 7) * 7 }, (_, index) => {
          const day = days[index - offset];
          if (!day) return <span className="tm-blank" key={index} aria-hidden="true" />;
          const row = counts.get(day);
          const summary = categories
            .map(([key, one, many]) => {
              const count = row?.[key] ?? 0;
              return `${count} ${count === 1 ? one : many}`;
            })
            .join(', ');
          const label = `${dateLabel(day, { dateStyle: 'long' })}: ${summary}`;
          return (
            <button
              key={day}
              aria-label={label}
              title={label}
              aria-current={day === current ? 'date' : undefined}
              aria-pressed={day === result.filter.day}
              onClick={() => select(day)}
            >
              <time dateTime={day}>{Number(day.slice(-2))}</time>
              <span aria-hidden="true">
                {categories.map(([key]) =>
                  row?.[key] ? <i key={key} className={`tm-mark ${key}`} /> : null,
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="tm-legend">
        {categories.map(([key, one, many]) => {
          const total = result.days.reduce((sum, day) => sum + day[key], 0);
          return (
            <span key={key}>
              <i aria-hidden="true" className={`tm-mark ${key}`} />
              {total} {total === 1 ? one : many}
            </span>
          );
        })}
      </div>
    </>
  );
}

function CalendarRow({ entry }: { entry: CalendarEntry }) {
  const { kind, listId, id, day, originalDay } = entry;
  const category = kind === 'activity' ? 'activities' : kind === 'visit' ? 'visits' : 'planned';
  const source = kind === 'inbox' ? 'Unfiled' : entry.listName;
  const href = recordHref(listId, kind === 'inbox' ? 'inbox' : kind === 'revisit' ? 'item' : 'log', id);
  const key = `calendar-${kind}-${id}`;
  return (
    <li className="tm-row">
      <span className="tm-art">
        <RecallCover listId={listId} listName={source} activity={kind === 'activity'} />
      </span>
      <span>
        <span id={`${key}-kind`} className="tm-kind">
          <i aria-hidden="true" className={`tm-mark ${category}`} />
          {calendarLabel(kind === 'inbox' ? 'revisit' : kind)}
        </span>
        <strong>
          <Link className="recall-record-link" to={href} aria-describedby={`${key}-kind ${key}-source`}>
            {entry.title}
          </Link>
        </strong>
        <span id={`${key}-source`}>
          <small>
            {source}
            {entry.archived ? ' · Archived' : ''}
          </small>
          {originalDay && originalDay !== day && (
            <small>
              Snoozed from{' '}
              <time dateTime={originalDay}>
                {dateLabel(originalDay, {
                  month: 'short',
                  day: 'numeric',
                  ...(originalDay.slice(0, 4) !== day.slice(0, 4) && { year: 'numeric' }),
                })}
              </time>{' '}
              to <time dateTime={day}>{dateLabel(day, { month: 'short', day: 'numeric' })}</time>
            </small>
          )}
        </span>
      </span>
      <ArrowUpRight size={17} aria-hidden="true" />
    </li>
  );
}

type CalendarRequest = { filter: CalendarFilter; cursor: string; previous?: ActivityCalendar };

export function ActivityCalendarPage() {
  usePageTitle('Activity calendar');
  const online = useConnection();
  const [initial] = useState<CalendarFilter>(() => {
    const day = today();
    return { month: day.slice(0, 7), day, includeArchived: false };
  });
  const draft = useDraft<CalendarFilter>(
    'activity-calendar',
    initial,
    (value): value is CalendarFilter => calendarFilter.safeParse(value).success,
  );
  const { form } = draft;
  const valid = calendarFilter.safeParse(form).success;
  const [request, setRequest] = useState<CalendarRequest | null>(null);
  const [editing, setEditing] = useState(false);
  const calendar = useQuery({
    queryKey: ['activity-calendar', request?.filter, request?.cursor],
    queryFn: ({ signal }) => api.calendar(request!.filter, request!.cursor, signal),
    enabled: !!request,
  });
  // Keep the last complete page visible if changing the day or page fails.
  const result = calendar.data ?? request?.previous;
  const day = result?.filter.day;
  const open = !result || editing;
  const monthInput = useRef<HTMLInputElement>(null);
  const changed =
    result && (form.month !== result.filter.month || form.includeArchived !== result.filter.includeArchived);
  const displayedMonth = result?.filter.month ?? (valid ? form.month : initial.month);
  const selectedCount = result?.days.find((row) => row.day === day);
  const total = categories.reduce((sum, [key]) => sum + (selectedCount?.[key] ?? 0), 0);
  const agendaHeading = useRef<HTMLHeadingElement>(null);
  const monthHeading = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef<'agenda' | 'month' | null>(null);
  useEffect(() => {
    if (!pendingFocus.current || !calendar.data || calendar.isFetching) return;
    const heading = pendingFocus.current === 'agenda' ? agendaHeading.current : monthHeading.current;
    pendingFocus.current = null;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [request, calendar.data, calendar.isFetching]);

  function show(filter: CalendarFilter, focus: 'agenda' | 'month', cursor = '') {
    pendingFocus.current = focus;
    setRequest({ filter, cursor, previous: result });
    if (
      calendar.isError &&
      request?.cursor === cursor &&
      request.filter.day === filter.day &&
      request.filter.includeArchived === filter.includeArchived
    )
      void calendar.refetch();
  }
  function select(day: string) {
    const next = {
      month: day.slice(0, 7),
      day,
      includeArchived: result?.filter.includeArchived ?? form.includeArchived,
    };
    if (!changed) draft.setForm(next);
    else if (form.month === next.month) draft.setForm({ ...form, day });
    if (result) show(next, 'agenda');
  }
  function month(value: string) {
    draft.setForm({ ...form, month: value, day: `${value}-01` });
    setEditing(true);
  }
  const feedback =
    !online && !calendar.isPaused ? (
      <p role="status">
        You're offline. Reconnect to open the calendar or refresh a day.
        {result && ' Showing the last opened entries.'}
      </p>
    ) : calendar.isPaused ? (
      <p role="status">
        You're offline. The calendar will refresh when you reconnect.
        {result && ' Showing the last opened entries.'}
      </p>
    ) : calendar.isFetching ? (
      <p role="status">{result ? 'Refreshing the calendar…' : 'Opening the calendar…'}</p>
    ) : calendar.isError ? (
      <p role="alert">
        {calendar.error.message}
        {result && ' Showing the last opened entries.'}{' '}
        <button className="outline" onClick={() => void calendar.refetch()}>
          Try calendar again
        </button>
      </p>
    ) : null;
  return (
    <main className="recall-page activity-calendar-page">
      <RecallHeading title="Activity calendar" back />
      <div className="tm tm-month">
        <section
          className={result ? 'calendar-month' : undefined}
          aria-label={result ? 'Month calendar' : 'Calendar choices'}
        >
          <header className="tm-bar">
            <h2 ref={monthHeading} id="calendar-month" tabIndex={-1}>
              <button
                aria-expanded={open}
                aria-controls="calendar-controls"
                onClick={() => (result ? setEditing(!editing) : monthInput.current?.focus())}
              >
                {dateLabel(`${displayedMonth}-01`, { month: 'long' })}{' '}
                <span>{displayedMonth.slice(0, 4)}</span>
                <CaretDown size={16} aria-hidden="true" />
              </button>
            </h2>
            <button
              className="tm-icon"
              aria-label="Previous month"
              disabled={!valid}
              onClick={() => month(shiftCalendarMonth(form.month, -1))}
            >
              <CaretLeft size={18} aria-hidden="true" />
            </button>
            <button className="outline tm-today" onClick={() => select(today())}>
              Today
            </button>
            <button
              className="tm-icon"
              aria-label="Next month"
              disabled={!valid}
              onClick={() => month(shiftCalendarMonth(form.month, 1))}
            >
              <CaretRight size={18} aria-hidden="true" />
            </button>
          </header>
          <form
            className="tm-form calendar-controls"
            id="calendar-controls"
            hidden={!open}
            onSubmit={(event) => {
              event.preventDefault();
              if (!valid || !online) return;
              show(form, 'month');
              setEditing(false);
            }}
          >
            <label>
              Month
              <input
                ref={monthInput}
                type="month"
                required
                value={form.month}
                onChange={(e) => month(e.target.value)}
              />
            </label>
            <label className="tm-check">
              <input
                type="checkbox"
                checked={form.includeArchived}
                onChange={(e) => draft.setForm({ ...form, includeArchived: e.target.checked })}
              />
              Include archived collections
            </label>
            <button className="primary" disabled={!valid || !online}>
              Show calendar
            </button>
            <p role="status">
              {draft.status || 'Calendar choices can recover on this account and device for seven days.'}
            </p>
          </form>
          {changed && !calendar.isFetching && (
            <p role="status">Your choices changed. Show calendar to apply them.</p>
          )}
          {!open && draft.status.includes('could not') && <p role="status">{draft.status}</p>}
          {result ? <MonthDays result={result} select={select} /> : feedback}
        </section>
        {result && day && (
          <section className="tm-agenda" aria-label="Selected day" aria-busy={calendar.isFetching}>
            <header>
              <a
                href="#calendar-month"
                aria-label={`${dateLabel(day, { dateStyle: 'long' })} — Choose another day`}
                title="Choose another day"
              >
                <time dateTime={day}>{Number(day.slice(-2))}</time>
              </a>
              <div>
                <h2 ref={agendaHeading} aria-label={day} tabIndex={-1}>
                  {dateLabel(day, { weekday: 'long' })}
                </h2>
                <span>{dateLabel(day, { month: 'long', year: 'numeric' })}</span>
              </div>
              <button
                className="tm-icon"
                aria-label="Refresh this day"
                title="Refresh this day"
                disabled={!online || calendar.isFetching}
                onClick={() => void calendar.refetch()}
              >
                <ArrowsClockwise size={19} aria-hidden="true" />
              </button>
            </header>
            {feedback}
            {!result.entries.length && <p>No saved plans or logs on this day.</p>}
            {total > result.entries.length && (
              <p>
                {result.entries.length} of {total} entries on this page.
              </p>
            )}
            <ul>
              {result.entries.map((entry) => (
                <CalendarRow key={`${entry.kind}:${entry.id}`} entry={entry} />
              ))}
            </ul>
            {request?.cursor && (
              <button className="outline" onClick={() => show(result.filter, 'agenda')}>
                First entries
              </button>
            )}
            {result.next && (
              <button className="outline" onClick={() => show(result.filter, 'agenda', result.next!)}>
                Next 50 entries
              </button>
            )}
          </section>
        )}
        <details className="tm-help" open={!result}>
          <summary>
            How dates work <CaretDown size={14} aria-hidden="true" />
          </summary>
          <p>
            Visits and activities use the dates you logged. Plans use the saved date or snooze. Opening a plan
            changes nothing. Worth sends no reminders.
          </p>
          <p>
            {(result?.filter ?? form).includeArchived
              ? 'Archived collections are included.'
              : 'Archived collections are excluded.'}
          </p>
        </details>
      </div>
    </main>
  );
}
