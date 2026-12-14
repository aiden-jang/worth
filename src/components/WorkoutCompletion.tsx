import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CaretDown,
  CaretUp,
  CheckCircle,
  Minus,
  X,
} from '@phosphor-icons/react';
import { useState, type Ref } from 'react';
import type { Log, WorkoutSession } from '../shared/models';
import { exerciseKey, type ExerciseAlias } from '../shared/activity-plans';
import { summarizeWorkout } from '../shared/workout-summary';
import { formatActivityMetric } from '../shared/workouts';
import { formatDate } from '../format';
import { Print } from './TrainingArt';

const receiptDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function VisitEntry({ log }: { log: Log }) {
  const [expanded, setExpanded] = useState(false);
  const count = log.exerciseSets?.length ?? 0;
  const details = formatActivityMetric({ ...log, exerciseSets: [] });
  return (
    <div className="tg-visitWrap">
      <button
        type="button"
        className="tg-visit"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <CheckCircle size={22} weight="fill" aria-hidden="true" />
        <strong>{log.title}</strong>
        <span>{count ? (count === 1 ? '1 set' : count + ' sets') : 'Logged'}</span>
        {expanded ? <CaretUp size={15} /> : <CaretDown size={15} />}
      </button>
      {expanded && (
        <div className="tg-breakdown">
          {log.exerciseSets?.map(({ weight, reps }, i) => (
            <span key={i}>
              <span className="sr-only">Set {i + 1} · </span>
              {reps ?? '—'} ×{' '}
              {weight === null ? 'Bodyweight' : weight + ' ' + (log.weightUnit ?? '(unit unknown)')}
            </span>
          ))}
          {details && <p>{details}</p>}
          {!count && <p>Individual sets were not recorded.</p>}
          {log.note && <p className="tg-entry-note">{log.note}</p>}
        </div>
      )}
    </div>
  );
}

function VisitLog({ workout, entries }: { workout: WorkoutSession; entries: Log[] }) {
  const planned = workout.plannedExercises ?? [];
  const skipped = new Set(workout.skippedExercises?.map(exerciseKey));
  const byExercise = new Map<string, Log[]>();
  for (const name of planned) byExercise.set(exerciseKey(name), []);
  const extras: Log[] = [];
  for (const entry of entries) (byExercise.get(exerciseKey(entry.title)) ?? extras).push(entry);
  const logged = Array.from(byExercise.values()).filter((group) => group.length).length;
  return (
    <>
      <div className="tg-between tg-section">
        <h2>Workout log</h2>
        {planned.length > 0 && (
          <span className="tg-mono">
            {logged} of {planned.length} logged
          </span>
        )}
      </div>
      {planned.map((name) => {
        const key = exerciseKey(name);
        const group = byExercise.get(key);
        if (group?.length) return group.map((log) => <VisitEntry key={log.id} log={log} />);
        return (
          <div className="tg-visitWrap" key={key}>
            <div className="tg-visit">
              <Minus size={22} aria-hidden="true" />
              <strong>{name}</strong>
              <span>{skipped.has(key) ? 'Skipped' : 'Not logged'}</span>
            </div>
          </div>
        );
      })}
      {extras.map((log) => (
        <VisitEntry key={log.id} log={log} />
      ))}
      {!entries.length && <p>No exercise entries were recorded for this visit.</p>}
    </>
  );
}

export function WorkoutCompletion({
  workout,
  logs,
  workouts,
  aliases,
  headingRef,
  onDismiss,
  onReview,
  onHistory,
  onProgress,
  onBack,
  listName,
}: {
  workout: WorkoutSession;
  logs: Log[];
  workouts: WorkoutSession[];
  aliases: ExerciseAlias[];
  headingRef: Ref<HTMLHeadingElement>;
  onDismiss: () => void;
  onReview: () => void;
  onHistory: (title: string) => void;
  onProgress?: () => void;
  onBack?: () => void;
  listName?: string;
}) {
  const summary = summarizeWorkout(workout, logs, workouts, aliases);
  const id = 'workout-finished-' + workout.id;
  return (
    <section className="training-ui workout-completion" aria-labelledby={id}>
      <header className="tg-heading">
        <div className="tg-between tg-recap-actions">
          <button type="button" className="tg-back" onClick={onBack ?? onDismiss}>
            <ArrowLeft size={17} />
            {listName || 'Activity'}
          </button>
          <button type="button" className="tg-icon" aria-label="Dismiss workout summary" onClick={onDismiss}>
            <X size={20} />
          </button>
        </div>
        <div className="tg-between">
          <h1 ref={headingRef} id={id} tabIndex={-1}>
            Workout finished.
          </h1>
          {onProgress && summary.improvements.length > 0 && (
            <button type="button" className="tg-outline tg-hide" onClick={onProgress}>
              View progress <ArrowUpRight size={17} />
            </button>
          )}
        </div>
      </header>
      <section className="tg-receipt">
        <div className="tg-receipt-name">
          <time className="tg-mono" dateTime={workout.happenedOn}>
            {receiptDate.format(new Date(workout.happenedOn + 'T00:00:00Z'))}
          </time>
          <h2>{workout.title}</h2>
        </div>
        <Print kind="finish" date={workout.happenedOn} />
        <dl className="workout-completion-totals tg-stats">
          <div>
            <dt>
              Exercises<span className="sr-only"> logged</span>
            </dt>
            <dd>{summary.exerciseCount}</dd>
          </div>
          <div>
            <dt>
              <span className="sr-only">Individual </span>Sets
            </dt>
            <dd>{summary.setCount}</dd>
          </div>
          <div>
            <dt>
              <span className="sr-only">Recorded </span>Reps
            </dt>
            <dd>{summary.reps ?? '—'}</dd>
          </div>
        </dl>
      </section>
      {summary.reps === null && summary.exerciseCount > 0 && (
        <p className="exercise-helper">Some individual sets or rep counts weren’t recorded.</p>
      )}
      <div className="tg-finished">
        <section>
          <VisitLog workout={workout} entries={summary.entries} />
          <div className="tg-flex tg-review">
            <button type="button" className="tg-outline" onClick={onReview}>
              Review workout
            </button>
            {onProgress && summary.improvements.length > 0 && (
              <button type="button" className="tg-simple tg-recap-progress" onClick={onProgress}>
                View progress <ArrowRight size={17} />
              </button>
            )}
          </div>
        </section>
        {summary.improvements.length ? (
          <aside className="tg-best" aria-label="From your saved sets">
            {summary.improvements.slice(0, 3).map((value) => {
              const previousDate = summary.previousDates.get(value.logId);
              return (
                <div key={value.logId}>
                  <div className="tg-flex">
                    <ArrowUp size={18} />
                    New best at {value.weight} {value.unit}
                  </div>
                  <h3>{value.title}</h3>
                  <p>
                    {value.weight} {value.unit} × {value.reps} reps
                  </p>
                  <small>
                    Previous best at this weight · {value.previous} {value.previous === 1 ? 'rep' : 'reps'}
                    {previousDate && ' on ' + formatDate(previousDate)}
                  </small>
                  <button
                    type="button"
                    className="tg-simple"
                    aria-label={'View progress for ' + value.title}
                    onClick={() => onHistory(value.title)}
                  >
                    View progress <ArrowRight size={18} />
                  </button>
                </div>
              );
            })}
          </aside>
        ) : (
          onProgress && (
            <aside className="tg-best">
              <h3>Exercise history</h3>
              <p>Compare sets from your saved visits.</p>
              <button type="button" className="tg-simple" onClick={onProgress}>
                View progress <ArrowRight size={18} />
              </button>
            </aside>
          )
        )}
      </div>
    </section>
  );
}
