import { WorkoutProgress } from './WorkoutProgress';
import { ArrowRight, Plus } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api';
import type { ExerciseAliases } from '../shared/activity-plans';
import { ExerciseAliasesEditor } from './ExerciseAliasesEditor';
import { formatDate, formatElapsedDays, today } from '../format';
import { useViewPreference } from '../hooks/useViewPreference';
import type { Log, WorkoutSession } from '../shared/models';
import { formatActivityMetric } from '../shared/workouts';
import { ActivityEditor } from './ActivityEditor';
import { RecordDetails } from './RecordDetails';
import { ActivityIllustration } from './ActivityIllustration';
import { CabinetEmptyState } from './CabinetEmptyState';
import { ExerciseDirectory, ExerciseHistory } from './ExerciseHistory';
import { WorkoutRoutines, type RoutineDraft } from './WorkoutRoutines';
import { WorkoutSessions } from './WorkoutSessions';

import '../training.css';

const sections = ['Overview', 'Routines', 'Progress'] as const;
type Section = (typeof sections)[number];

export function ActivityView({
  options,
  description,
  listId,
  listName,
  aliases,
  logs,
  loading,
  error,
  onRetry,
  newOpen,
  focusLogId,
  onCloseNew,
  onNew,
}: {
  options: ReactNode;
  description?: string | null;
  listId: string;
  listName: string;
  aliases: ExerciseAliases;
  logs: Log[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  newOpen: boolean;
  focusLogId: string | null;
  onCloseNew: () => void;
  onNew: (workoutId?: string, exercise?: string) => void;
}) {
  const [routeParams, setRouteParams] = useSearchParams();
  const startWorkout = useRef<HTMLButtonElement>(null);
  const sectionNav = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<Section>('Overview');
  const [focused, setFocused] = useState(false);
  const [startedId, setStartedId] = useState<string>();
  function showSection(next: Section, fromWorkout = false) {
    setFocused(false);
    setStartedId(undefined);
    setSection(next);
    if (fromWorkout)
      requestAnimationFrame(() => {
        sectionNav.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
        window.scrollTo(0, 0);
      });
  }
  const workoutsQuery = useQuery({ queryKey: ['workouts', listId], queryFn: () => api.workouts(listId) });
  const workouts = workoutsQuery.data?.workouts ?? [];
  const hasActiveWorkout = workouts.some((workout) => workout.status === 'active');
  const noWorkoutDataError = workoutsQuery.isError && !workoutsQuery.data;
  const [historyTitle, setHistoryTitle] = useState<string | null>(null);
  const [editingAliases, setEditingAliases] = useState(false);
  const [routineSeed, setRoutineSeed] = useState<RoutineDraft | null>(null);
  const [initialExercise, setInitialExercise] = useState('');
  const [creatingWorkout, setCreatingWorkout] = useState(routeParams.get('newWorkout') === '1');
  const [initialWorkout, setInitialWorkout] = useState<WorkoutSession | null>(null);
  const restoredWorkout =
    initialWorkout ?? workouts.find((workout) => workout.id === routeParams.get('workout')) ?? null;
  const restoredExercise = initialExercise || routeParams.get('exercise') || '';
  const [selected, setSelected] = useState<Log | null>(null);
  const [reading, setReading] = useState(routeParams.get('view') === '1');
  const [repeatLog, setRepeatLog] = useState<Log | null>(null);
  const [query, setQuery] = useViewPreference(`activity:${listId}:query`, '');
  const [sort, setSort] = useViewPreference<'newest' | 'oldest' | 'name'>(
    `activity:${listId}:sort`,
    'newest',
  );
  const [period, setPeriod] = useViewPreference<'all' | '7d' | '30d' | 'year'>(
    `activity:${listId}:period`,
    'all',
  );
  const periodStart = activityPeriodStart(period);
  const workoutNames = new Map(workouts.map((workout) => [workout.id, workout.title]));
  const visible = logs
    .filter(
      (log) =>
        `${log.title} ${log.note} ${workoutNames.get(log.workoutId ?? '') ?? ''}`
          .toLocaleLowerCase()
          .includes(query.toLocaleLowerCase()) &&
        (!periodStart || log.happenedOn >= periodStart),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.title.localeCompare(b.title)
        : sort === 'oldest'
          ? a.happenedOn.localeCompare(b.happenedOn)
          : b.happenedOn.localeCompare(a.happenedOn),
    );
  const lastLog = logs.reduce<Log | null>(
    (latest, log) => (!latest || log.happenedOn > latest.happenedOn ? log : latest),
    null,
  );
  const ungrouped = visible.filter((log) => !log.workoutId || noWorkoutDataError);
  const hasFilters = Boolean(query.trim()) || sort !== 'newest' || period !== 'all';

  function clearFilters() {
    setQuery('');
    setSort('newest');
    setPeriod('all');
  }

  function close() {
    setSelected(null);
    setRepeatLog(null);
    setInitialWorkout(null);
    setInitialExercise('');
    if (newOpen || focusLogId) onCloseNew();
  }

  useEffect(() => {
    if (!focusLogId) return;
    const log = logs.find((entry) => entry.id === focusLogId);
    if (log) {
      setSelected(log);
      setReading(routeParams.get('view') === '1');
    }
  }, [focusLogId, logs, routeParams]);

  useEffect(() => {
    const openNewLog = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        document.querySelector('dialog[open]') ||
        event.key.toLocaleLowerCase() !== 'a'
      )
        return;
      const target = event.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.closest('button, a, [role="button"]')
      )
        return;
      event.preventDefault();
      onNew();
    };
    window.addEventListener('keydown', openNewLog);
    return () => window.removeEventListener('keydown', openNewLog);
  }, [onNew]);

  const workoutFirst =
    workouts.length > 0 || logs.some((log) => log.exercise) || /gym|workout|training/i.test(listName);
  const canShowWorkout = !error && !loading && !noWorkoutDataError && !workoutsQuery.isPending;
  const overview = section === 'Overview';
  const inSession = focused && canShowWorkout && overview;
  const start = (
    <button
      ref={startWorkout}
      type="button"
      className={hasActiveWorkout || !workoutFirst ? 'tg-outline' : 'tg-btn'}
      disabled={!canShowWorkout}
      onClick={() => setCreatingWorkout(true)}
    >
      <Plus size={18} /> Start workout
    </button>
  );

  if (loading || error)
    return (
      <>
        <h1>{listName}</h1>
        {loading ? (
          <p className="loading-line">Loading activity…</p>
        ) : (
          <p className="error-banner" role="alert">
            Couldn't load the activity log. <button onClick={onRetry}>Try again</button>
          </p>
        )}
      </>
    );

  return (
    <section className={`activity-view ${workoutFirst ? 'workout-first' : 'activity-first'}`}>
      {!inSession && (
        <>
          <header className="tg-heading">
            <div className="tg-between tg-pageTitle">
              <div className="training-ui">
                <h1>{listName}</h1>
              </div>
              <div className="tg-flex tg-tools">
                <div className="training-ui">
                  <button
                    type="button"
                    className={workoutFirst ? 'tg-outline' : 'tg-btn'}
                    onClick={() => onNew()}
                  >
                    <Plus size={17} /> Add activity
                  </button>
                </div>
                {options}
              </div>
            </div>
            {description && <p className="tg-description">{description}</p>}
          </header>
          <div ref={sectionNav} className="training-ui tg-tabs" role="group" aria-label="Activity sections">
            {sections.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={name === section}
                onClick={() => showSection(name)}
              >
                {name}
              </button>
            ))}
          </div>
          {overview && !hasActiveWorkout && <div className="training-ui tg-start">{start}</div>}
          {overview && !logs.length && !workouts.length && canShowWorkout && (
            <CabinetEmptyState
              art={<ActivityIllustration />}
              title="Nothing here yet."
              description="Start a workout or add one activity. Routines are optional."
            />
          )}
        </>
      )}
      {workoutsQuery.isError && workoutsQuery.data && (
        <p className="error-banner" role="alert">
          Couldn’t refresh workouts. Your saved view is still here.{' '}
          <button onClick={() => void workoutsQuery.refetch()}>Try again</button>
        </p>
      )}
      {noWorkoutDataError && (
        <p className="error-banner" role="alert">
          Couldn't load workouts. <button onClick={() => void workoutsQuery.refetch()}>Try again</button>
        </p>
      )}
      {workoutsQuery.isPending && <p className="loading-line">Loading workouts…</p>}
      {section === 'Routines' && (
        <WorkoutRoutines
          listId={listId}
          seed={routineSeed}
          onCloseSeed={() => setRoutineSeed(null)}
          onStarted={(workout) => {
            clearFilters();
            setStartedId(workout.id);
            setSection('Overview');
          }}
        />
      )}
      {section === 'Progress' && (
        <>
          {canShowWorkout && (
            <WorkoutProgress
              workouts={workouts}
              listId={listId}
              logs={logs}
              aliases={aliases.groups}
              onHistory={setHistoryTitle}
            />
          )}
          <ExerciseDirectory
            logs={logs}
            listId={listId}
            aliases={aliases.groups}
            onOpen={setHistoryTitle}
            onManageAliases={() => setEditingAliases(true)}
          />
        </>
      )}
      {canShowWorkout && overview && (
        <WorkoutSessions
          listName={listName}
          initialActiveId={startedId}
          onProgress={() => showSection('Progress', true)}
          onFocusChange={setFocused}
          aliases={aliases.groups}
          onHistory={setHistoryTitle}
          onShowAll={clearFilters}
          onDismissSummary={() => requestAnimationFrame(() => startWorkout.current?.focus())}
          afterActive={
            <>
              {lastLog && !workouts.some((workout) => workout.status === 'active') && (
                <section className="activity-summary" aria-label="Latest activity">
                  <div>
                    <span>Last done</span>
                    <strong>{lastLog.title}</strong>
                  </div>
                  <div>
                    <span>{formatElapsedDays(lastLog.happenedOn)}</span>
                    <small>{formatDate(lastLog.happenedOn)}</small>
                  </div>
                  <button
                    className="activity-summary-again"
                    type="button"
                    onClick={() => {
                      setInitialWorkout(null);
                      setInitialExercise('');
                      setRepeatLog(lastLog);
                      onNew();
                    }}
                  >
                    Log again <ArrowRight size={15} />
                  </button>
                </section>
              )}
              {hasActiveWorkout && <div className="training-ui tg-start tg-another">{start}</div>}
              <details className="activity-secondary" open={hasFilters || undefined}>
                <summary>Search past activity{hasFilters ? ' · Filters on' : ''}</summary>
                <p className="exercise-helper">
                  Filters apply to past workouts and other activity. Current workouts stay visible.
                </p>{' '}
                <div className="activity-tools">
                  <input
                    aria-label="Search activity"
                    placeholder="Find a log"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <select
                    aria-label="Sort activity"
                    value={sort}
                    onChange={(event) => setSort(event.target.value as typeof sort)}
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="name">Name</option>
                  </select>
                  <select
                    aria-label="Time period"
                    value={period}
                    onChange={(event) => setPeriod(event.target.value as typeof period)}
                  >
                    <option value="all">All time</option>
                    <option value="7d">Last 7 days</option>
                    <option value="30d">Last 30 days</option>
                    <option value="year">This year</option>
                  </select>
                  {hasFilters && (
                    <button className="clear-filters" type="button" onClick={clearFilters}>
                      Clear filters
                    </button>
                  )}
                  <span role="status">
                    {visible.length} of {logs.length} {logs.length === 1 ? 'log' : 'logs'}
                  </span>
                </div>
              </details>
            </>
          }
          listId={listId}
          creating={creatingWorkout}
          onCloseCreate={() => {
            setCreatingWorkout(false);
            if (routeParams.has('newWorkout')) {
              const next = new URLSearchParams(routeParams);
              next.delete('newWorkout');
              setRouteParams(next, { replace: true });
            }
          }}
          workouts={workouts}
          logs={logs}
          visibleLogs={visible}
          query={query}
          periodStart={periodStart}
          sort={sort}
          onOpen={(log) => {
            setReading(false);
            setSelected(log);
          }}
          onSaveRoutine={(workout, entries) => {
            const names = [
              ...(workout.plannedExercises ?? []),
              ...entries.map((entry) => entry.title),
            ].filter((name) => name.trim());
            const seen = new Set<string>();
            showSection('Routines');
            setRoutineSeed({
              title: workout.title,
              targets: workout.targets ?? [],
              exercises: names.filter((name) => {
                const key = name.trim().replace(/\s+/g, ' ').toLowerCase();
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              }),
            });
          }}
          onAdd={(workout, title = '') => {
            setRepeatLog(null);
            setInitialWorkout(workout);
            setInitialExercise(title);
            onNew(workout.id, title);
          }}
        />
      )}
      {overview && !inSession && (
        <>
          {ungrouped.length > 0 && workouts.length > 0 && <p className="activity-month">OTHER LOGS</p>}
          {!visible.length && !workouts.length && logs.length > 0 ? (
            <CabinetEmptyState title="Nothing matches." description="Try another search.">
              {hasFilters && (
                <button className="button button-outline" type="button" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </CabinetEmptyState>
          ) : ungrouped.length > 0 ? (
            <div className="activity-rows">
              {ungrouped.map((log, index) => {
                const previous = ungrouped[index - 1];
                const month = activityMonthLabel(log.happenedOn);
                const showMonth =
                  sort !== 'name' && (!previous || activityMonthLabel(previous.happenedOn) !== month);
                return (
                  <Fragment key={log.id}>
                    {showMonth && <p className="activity-month">{month}</p>}
                    <article className="activity-row" data-log-id={log.id}>
                      <span className="activity-date">
                        {formatElapsedDays(log.happenedOn)}
                        <small>{formatDate(log.happenedOn)}</small>
                      </span>
                      <button
                        className="activity-main"
                        onClick={() => {
                          setReading(true);
                          setSelected(log);
                        }}
                      >
                        <strong>{log.title}</strong>
                        <small>{formatActivityMetric(log) || log.note || 'View detail'}</small>
                      </button>
                      {log.hasPhoto && (
                        <img src={`/api/logs/${log.id}/photo?v=${log.updatedAt}`} alt="" loading="lazy" />
                      )}
                      <button
                        className="activity-again"
                        onClick={() => {
                          setInitialWorkout(null);
                          setInitialExercise('');
                          setRepeatLog(log);
                          onNew();
                        }}
                      >
                        Again <ArrowRight size={15} />
                      </button>
                    </article>
                  </Fragment>
                );
              })}
            </div>
          ) : null}
        </>
      )}
      {historyTitle && (
        <ExerciseHistory
          aliases={aliases.groups}
          key={historyTitle}
          listId={listId}
          title={historyTitle}
          logs={logs}
          workouts={workouts}
          onClose={() => setHistoryTitle(null)}
        />
      )}
      {selected && reading && !newOpen ? (
        <RecordDetails
          key={selected.id}
          record={{ kind: 'log', log: selected }}
          listName={listName}
          onClose={close}
          onEdit={() => {
            setReading(false);
            const next = new URLSearchParams(routeParams);
            next.delete('view');
            setRouteParams(next, { replace: true });
          }}
        />
      ) : (
        (newOpen || selected) &&
        (!routeParams.get('workout') || !workoutsQuery.isPending) && (
          <ActivityEditor
            aliases={aliases.groups}
            key={selected?.id ?? `new-${repeatLog?.id ?? restoredWorkout?.id ?? 'blank'}-${restoredExercise}`}
            listId={listId}
            log={newOpen ? null : selected}
            repeatLog={repeatLog}
            existingTitles={logs.map((entry) => entry.title)}
            logs={logs}
            workouts={
              initialWorkout && !workouts.some((workout) => workout.id === initialWorkout.id)
                ? [initialWorkout, ...workouts]
                : workouts
            }
            initialWorkout={restoredWorkout}
            initialExercise={restoredExercise}
            workoutsLoading={workoutsQuery.isPending || workoutsQuery.isError}
            onClose={close}
            onNext={(workout, title) => {
              setInitialWorkout(workout);
              setInitialExercise(title);
              onNew(workout.id, title);
            }}
          />
        )
      )}
      {editingAliases && (
        <ExerciseAliasesEditor listId={listId} current={aliases} onClose={() => setEditingAliases(false)} />
      )}
    </section>
  );
}

function activityPeriodStart(period: 'all' | '7d' | '30d' | 'year'): string | null {
  if (period === 'all') return null;
  if (period === 'year') return `${today().slice(0, 4)}-01-01`;
  const date = new Date(`${today()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (period === '7d' ? 6 : 29));
  return date.toISOString().slice(0, 10);
}

function activityMonthLabel(value: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00Z`),
  );
}
