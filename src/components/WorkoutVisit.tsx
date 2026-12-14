import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CaretRight,
  Check,
  ClockCounterClockwise,
  PencilSimple,
  Play,
  Plus,
} from '@phosphor-icons/react';
import { formatDate, today } from '../format';
import { exerciseKey, targetSummary, type RoutineTarget, type ExerciseAlias } from '../shared/activity-plans';
import type { Log, WorkoutSession } from '../shared/models';
import { recordedWorkoutTotals } from '../shared/workout-summary';
import { formatActivityMetric, previousExercise } from '../shared/workouts';
import { Print, Segments, workoutKind } from './TrainingArt';
import { RestTimer } from './RestTimer';
import '../session-detail.css';

function shortDate(day: string) {
  return day.slice(0, 4) === today().slice(0, 4) ? formatDate(day).split(',')[0] : formatDate(day);
}

function exerciseCount(logged: number, total: number, hasPlan: boolean) {
  return `${logged}${hasPlan ? ' of ' + total : ''} ${total === 1 ? 'exercise' : 'exercises'}`;
}

function setCount(entries: Log[]) {
  const { setCount: sets, reps } = recordedWorkoutTotals(entries);
  if (!sets) return 'No individual sets recorded';
  return `${sets} ${sets === 1 ? 'set' : 'sets'}${reps === null ? ' · Rep counts incomplete' : ''}`;
}

function goalDetail(target: RoutineTarget | undefined) {
  if (!target) return 'Not logged';
  const { sets, reps } = target;
  const compact = sets !== null && reps !== null;
  const numbers = compact ? `${sets} × ${reps} reps` : '';
  const details = targetSummary(compact ? { ...target, sets: null, reps: null } : target);
  return [numbers, details, target.note].filter(Boolean).join(' · ') || 'Not logged';
}

function setDetail(log: Log) {
  const sets = log.exerciseSets;
  if (!sets?.length) return formatActivityMetric(log) || 'Logged';
  const weight = sets[0].weight;
  const same = sets.every((set) => set.weight === weight);
  const unit = log.weightUnit ?? 'unit unknown';
  const amount = (value: number | null) => (value === null ? 'Bodyweight' : `${value} ${unit}`);
  if (sets.length > 6) return setCount([log]);
  if (!same) return sets.map((set) => `${set.reps ?? '—'} × ${amount(set.weight)}`).join(' · ');
  return sets.map((set) => set.reps ?? '—').join(' / ') + ' reps · ' + amount(weight);
}

// A saved row has an identity of its own. Match each planned name once, leaving
// additional entries for the same exercise in their original recording order.
function lineup(workout: WorkoutSession, entries: Log[]) {
  const remaining = new Map(entries.map((entry) => [entry.id, entry]));
  const rows: { name: string; log?: Log }[] = [];
  for (const name of workout.plannedExercises ?? []) {
    const log = entries.find(
      (entry) => remaining.has(entry.id) && exerciseKey(entry.title) === exerciseKey(name),
    );
    if (log) remaining.delete(log.id);
    else if (workout.skippedExercises?.includes(name)) continue;
    rows.push({ name, log });
  }
  for (const log of remaining.values()) rows.push({ name: log.title, log });
  return rows;
}

function Week({ workouts, onProgress }: { workouts: WorkoutSession[]; onProgress: () => void }) {
  const end = Date.parse(today() + 'T00:00:00Z');
  const days = Array.from({ length: 7 }, (_, i) => new Date(end - (6 - i) * 86400000));
  const start = days[0].toISOString().slice(0, 10);
  const endDay = days[6].toISOString().slice(0, 10);
  const visits = workouts.filter((w) => w.happenedOn >= start && w.happenedOn <= endDay);
  const active = visits.filter((w) => w.status === 'active').length;
  return (
    <>
      <div className="tg-between">
        <h2>Last 7 days</h2>
        <button type="button" className="tg-icon" onClick={onProgress} aria-label="View progress">
          <ArrowUpRight size={21} />
        </button>
      </div>
      <div className="tg-days">
        {days.map((date) => {
          const day = date.toISOString().slice(0, 10);
          const matches = visits.filter((w) => w.happenedOn === day);
          const ongoing = matches.filter((w) => w.status === 'active').length;
          const done = matches.length - ongoing;
          return (
            <div key={day}>
              <span className="sr-only">
                {formatDate(day)}, {done} finished, {ongoing} in progress
              </span>
              <span aria-hidden="true">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][date.getUTCDay()]}</span>
              <b aria-hidden="true" className={[done ? 'done' : '', ongoing ? 'today' : ''].join(' ')}>
                {date.getUTCDate()}
              </b>
            </div>
          );
        })}
      </div>
      <div className="tg-key">
        <span>
          <i />
          {visits.length - active} finished
        </span>
        <span>
          <i />
          {active} in progress
        </span>
      </div>
    </>
  );
}

interface Visit {
  workout: WorkoutSession;
  entries: Log[];
}

export function CurrentWorkout({
  workout,
  entries,
  workouts,
  onProgress,
  onResume,
  onFinish,
  onAdd,
  saving,
  showWeek,
}: Visit & {
  workouts: WorkoutSession[];
  onProgress: () => void;
  onResume: () => void;
  onFinish: () => void;
  onAdd: (workout: WorkoutSession, name?: string) => void;
  saving: boolean;
  showWeek: boolean;
}) {
  const rows = lineup(workout, entries);
  const next = rows.find((row) => !row.log)?.name;
  const hasPlan = !!workout.plannedExercises?.length && rows.length > 0;
  return (
    <div className="tg-top training-ui">
      <article className="tg-current" aria-labelledby={`workout-heading-${workout.id}`}>
        <div className="tg-summary">
          <span className="tg-status">
            <i />
            In progress <span>·</span>{' '}
            {workout.happenedOn === today() ? 'Today' : shortDate(workout.happenedOn)}
          </span>
          <h2 id={`workout-heading-${workout.id}`} tabIndex={-1}>
            {workout.title}
          </h2>
          <p className="tg-quiet">
            {exerciseCount(entries.length, rows.length, hasPlan)} logged <span className="tg-dot">·</span>{' '}
            {setCount(entries)}
          </p>
          {hasPlan && <Segments total={rows.length} done={entries.length} />}
          <div className="tg-action">
            <button type="button" className="tg-btn" onClick={onResume}>
              <Play weight="fill" size={16} />
              Resume workout
            </button>
            <button
              type="button"
              className="tg-simple"
              aria-label="Finish workout"
              disabled={saving}
              onClick={onFinish}
            >
              Finish
            </button>
          </div>
        </div>
        <Print kind={workoutKind(workout.title)} date={workout.happenedOn} />
      </article>
      <div className="tg-week">
        {showWeek && <Week workouts={workouts} onProgress={onProgress} />}
        <button
          type="button"
          className="tg-next"
          aria-label={
            next ? `Log exercise for ${next} in ${workout.title}` : `Add exercise to ${workout.title}`
          }
          onClick={() => onAdd(workout, next)}
        >
          <span>
            <small>
              {next
                ? 'Up next'
                : entries.length || hasPlan
                  ? 'Another exercise?'
                  : 'Add the first exercise to this visit.'}
            </small>
            <strong>{next || 'Add exercise'}</strong>
          </span>
          <ArrowRight size={20} />
        </button>
      </div>
    </div>
  );
}

type Actions = {
  onEdit: (workout: WorkoutSession) => void;
  onSaveRoutine: (workout: WorkoutSession, entries: Log[]) => void;
  onAdd: (workout: WorkoutSession, name?: string) => void;
  onOpen: (log: Log) => void;
  onSkip: (workout: WorkoutSession, names: string[]) => void;
  saving: boolean;
};

type Active = {
  listName: string;
  onBack: () => void;
  onFinish: () => void;
  workouts: WorkoutSession[];
  logs: Log[];
  aliases: ExerciseAlias[];
};
type History = {
  onReopen: () => void;
  visibleLogIds: Set<string>;
  query: string;
};

export function WorkoutVisit({
  workout,
  entries,
  actions,
  active,
  history,
}: Visit & {
  actions: Actions;
  active?: Active;
  history?: History;
}) {
  const rows = lineup(workout, entries);
  const pending = rows.filter((row) => !row.log);
  const next = pending[0]?.name;
  const targetFor = (name: string) =>
    workout.targets?.find((t) => exerciseKey(t.exercise) === exerciseKey(name));
  const previous =
    active &&
    next &&
    previousExercise(active.logs, {
      title: next,
      happenedOn: workout.happenedOn,
      workoutId: workout.id,
      beforeCreatedAt: workout.createdAt,
      aliases: active.aliases,
      workouts: active.workouts,
    });
  const shown = history
    ? rows.filter((row) =>
        row.log
          ? history.visibleLogIds.has(row.log.id)
          : !history.query ||
            workout.title.toLowerCase().includes(history.query) ||
            row.name.toLowerCase().includes(history.query),
      )
    : rows;
  const skipped = workout.skippedExercises ?? [];
  const options = (
    <details data-menu className="collection-options workout-options">
      <summary aria-label={`Workout options for ${workout.title}`}>•••</summary>
      <div className="collection-options-panel">
        <button
          type="button"
          className="button button-outline"
          aria-label={`Edit workout ${workout.title}`}
          onClick={() => actions.onEdit(workout)}
        >
          Edit workout
        </button>
        {(entries.length > 0 || !!workout.plannedExercises?.length) && (
          <button
            type="button"
            className="button button-outline"
            aria-label={`Save as routine: ${workout.title}`}
            onClick={() => actions.onSaveRoutine(workout, entries)}
          >
            Save as routine
          </button>
        )}
      </div>
    </details>
  );

  return (
    <div className={active ? 'training-ui tg-active' : 'tg-pastDetail'}>
      {active ? (
        <header className="tg-heading">
          <button
            type="button"
            className="tg-back"
            aria-label={`Back to ${active.listName}`}
            onClick={active.onBack}
          >
            <ArrowLeft size={17} />
            {active.listName}
          </button>
          <div className="tg-between">
            <h1 tabIndex={-1} id={`workout-heading-${workout.id}`}>
              {workout.title}
            </h1>
            <div className="tg-flex">
              <button
                type="button"
                disabled={actions.saving}
                className="tg-outline tg-finishBtn"
                aria-label="Finish workout"
                onClick={active.onFinish}
              >
                Finish <span>workout</span>
                <Check size={17} />
              </button>
              {options}
            </div>
          </div>
          <div className="tg-sub">
            <span className="tg-status">
              <i />
              In progress
            </span>
            <span className="tg-dot">·</span>
            {new Date(workout.happenedOn + 'T00:00:00Z').toLocaleDateString('en-US', {
              timeZone: 'UTC',
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: workout.happenedOn.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric',
            })}
          </div>
        </header>
      ) : (
        <div className="tg-between">
          <span className="tg-quiet">{formatDate(workout.happenedOn)}</span>
          <div className="tg-flex">
            <button
              type="button"
              className="tg-outline"
              disabled={actions.saving}
              onClick={history?.onReopen}
            >
              Reopen workout
            </button>
            {options}
          </div>
        </div>
      )}
      <div className={active ? 'tg-session' : undefined}>
        <div className="tg-currentList">
          {active ? (
            <>
              <div className="tg-between tg-total">
                <span>
                  <b>{entries.length}</b>{' '}
                  {workout.plannedExercises?.length && rows.length ? `of ${rows.length} ` : ''}
                  {rows.length === 1 ? 'exercise' : 'exercises'}
                </span>
                <span>{setCount(entries)}</span>
              </div>
              {!!workout.plannedExercises?.length && rows.length > 0 && (
                <Segments total={rows.length} done={entries.length} />
              )}
            </>
          ) : (
            <>
              {pending.length > 0 && (
                <p className="tg-quiet">
                  {pending.length} planned {pending.length === 1 ? 'exercise was' : 'exercises were'} left
                  unlogged.
                </p>
              )}
              {shown.length !== rows.length && (
                <p className="tg-quiet">
                  Showing {shown.length} of {rows.length} exercises.
                </p>
              )}
            </>
          )}
          {!rows.length && !skipped.length && (
            <p className="tg-empty">Add the first exercise to this visit.</p>
          )}
          <div className="tg-exercises">
            {shown.map(({ name, log }, index) => {
              const isNext = active && !log && name === next;
              const target = targetFor(name);
              return (
                <button
                  type="button"
                  className="tg-exercise"
                  key={log?.id ?? 'pending:' + name}
                  data-state={log ? 'done' : isNext ? 'next' : 'later'}
                  aria-label={
                    log
                      ? `Edit ${log.title} in ${workout.title}`
                      : `Log exercise for ${name} in ${workout.title}`
                  }
                  aria-describedby={`exercise-detail-${workout.id}-${index}`}
                  onClick={() => (log ? actions.onOpen(log) : actions.onAdd(workout, name))}
                >
                  <span className="tg-now">
                    {log ? <Check weight="bold" size={18} /> : String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="tg-focus">
                    {isNext && <small className="tg-mini">Up next</small>}
                    <strong>{log?.title ?? name}</strong>
                    <small id={`exercise-detail-${workout.id}-${index}`}>
                      {log ? setDetail(log) : goalDetail(target)}
                    </small>
                  </span>
                  {isNext ? (
                    <span className="tg-btn">
                      Log<span className="tg-hide"> exercise</span>
                      <ArrowRight size={18} />
                    </span>
                  ) : log ? (
                    <span className="tg-quiet tg-edit">
                      Edit
                      <PencilSimple size={17} />
                    </span>
                  ) : (
                    <CaretRight size={17} />
                  )}
                </button>
              );
            })}
          </div>
          <div className="tg-between tg-visitTools">
            <button
              type="button"
              className="tg-simple"
              aria-label={`Add exercise to ${workout.title}`}
              onClick={() => actions.onAdd(workout)}
            >
              <Plus size={17} />
              Add exercise
            </button>
            {(pending.length > 0 || skipped.length > 0) && (
              <details className="tg-skip">
                <summary>Skip or restore{skipped.length ? ` (${skipped.length} skipped)` : ''}</summary>
                {pending.map(({ name }) => (
                  <div className="tg-between" key={name}>
                    <span>{name}</span>
                    <button
                      type="button"
                      className="tg-simple"
                      disabled={actions.saving}
                      aria-label={`Skip ${name} for this visit`}
                      onClick={() => actions.onSkip(workout, [...skipped, name])}
                    >
                      Skip
                    </button>
                  </div>
                ))}
                {skipped.map((name) => (
                  <div className="tg-between" key={name}>
                    <span>{name}</span>
                    <button
                      type="button"
                      className="tg-simple"
                      disabled={actions.saving}
                      aria-label={`Restore ${name} for this visit`}
                      onClick={() =>
                        actions.onSkip(
                          workout,
                          skipped.filter((n) => n !== name),
                        )
                      }
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </details>
            )}
          </div>
        </div>
        {active && (
          <div className="tg-clockRail">
            <RestTimer
              key={workout.id}
              variant="training"
              workoutId={workout.id}
              plannedSeconds={next ? targetFor(next)?.restSeconds : undefined}
            />
            {previous && (
              <div className="tg-last">
                <div className="tg-between">
                  <span className="tg-flex">
                    <ClockCounterClockwise size={18} />
                    Last visit
                  </span>
                  <span>{shortDate(previous.happenedOn)}</span>
                </div>
                <strong>{previous.title}</strong>
                <p>{setDetail(previous)}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
