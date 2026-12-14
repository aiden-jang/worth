import { ArrowRight, ArrowUpRight, CaretDown } from '@phosphor-icons/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { today, formatDate } from '../format';
import type { ExerciseAlias } from '../shared/activity-plans';
import { exerciseDirectory, exerciseHistory, exerciseValue } from '../shared/exercise-history';
import type { Log, WorkoutSession } from '../shared/models';
import { formatActivityMetric } from '../shared/workouts';
import '../progress-detail.css';

const day = 86_400_000;
const shortFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
function shortDate(date: string) {
  return shortFormatter.format(new Date(date + 'T00:00:00Z'));
}

function WeeklyProgress({ workouts, end }: { workouts: WorkoutSession[]; end: string }) {
  const [weeks, setWeeks] = useState(4);
  const [selected, setSelected] = useState<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const endTime = Date.parse(end + 'T00:00:00Z');
  const buckets = Array.from({ length: weeks }, (_, i) => ({
    date: new Date(endTime - (weeks - i - 1) * 7 * day).toISOString().slice(0, 10),
    count: 0,
  }));
  let prior = 0;
  for (const workout of workouts) {
    if (workout.status !== 'finished' || workout.happenedOn > end) continue;
    const age = Math.floor((endTime - Date.parse(workout.happenedOn + 'T00:00:00Z')) / (day * 7));
    if (age < weeks) buckets[weeks - 1 - age].count++;
    else if (age < weeks * 2) prior++;
  }
  const current = buckets.reduce((count, week) => count + week.count, 0);
  const max = Math.max(1, ...buckets.map((week) => week.count));
  const active = buckets.find((week) => week.date === selected) ?? buckets[weeks - 1];
  useLayoutEffect(() => {
    const node = scroll.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, [weeks]);
  return (
    <section className="tg-graph workout-progress" aria-label="Workout progress">
      <div className="tg-between">
        <h2>Workout progress</h2>
        <div className="tg-switch" role="group" aria-label="Progress period">
          {[4, 12].map((n) => (
            <button
              type="button"
              key={n}
              aria-label={n + ' weeks'}
              aria-pressed={weeks === n}
              onClick={() => {
                setWeeks(n);
                setSelected(null);
              }}
            >
              {n}W
            </button>
          ))}
        </div>
      </div>
      <div className="tg-big">
        <b>{current}</b> finished {current === 1 ? 'workout' : 'workouts'}
      </div>
      <p className="tg-quiet">
        {prior} in the previous {weeks} weeks
      </p>
      <div ref={scroll} className="tg-bars-scroll">
        <div className={'tg-bars tg-w' + weeks}>
          {buckets.map((week, i) => (
            <button
              type="button"
              key={week.date}
              className="tg-col"
              aria-pressed={active.date === week.date}
              aria-label={
                'Week ending ' +
                formatDate(week.date) +
                ', ' +
                week.count +
                (week.count === 1 ? ' finished workout' : ' finished workouts')
              }
              onClick={() => setSelected(week.date)}
            >
              <span className="tg-fill" style={{ height: (week.count * 80) / max + '%' }}>
                <b>{week.count}</b>
              </span>
              <span>{weeks === 4 || i % 3 === 0 ? shortDate(week.date) : ''}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="tg-between tg-readout" role="status">
        <span>Week ending {shortDate(active.date)}</span>
        <b>{active.count} finished</b>
      </div>
      <p className="sr-only">Seven-day periods ending today. Active workouts are excluded.</p>
    </section>
  );
}

type Metric = 'lb' | 'kg' | 'reps';

function chartValue(log: Log, metric: Metric) {
  if (metric !== 'reps' && !log.weightUnit) return null;
  return exerciseValue(log, metric);
}

function loadLabel(log: Log) {
  const sets = log.exerciseSets;
  if (!sets?.length) return '—';
  const first = sets[0].weight;
  if (sets.some((set) => set.weight !== first)) return 'Mixed weights';
  return first === null ? 'Bodyweight' : first + ' ' + (log.weightUnit ?? '(unit unknown)');
}

function repLabel(log: Log, showWeights = false) {
  const sets = log.exerciseSets;
  if (!sets?.length) return formatActivityMetric(log) || 'No individual sets';
  if (showWeights && sets.some((set) => set.weight !== sets[0].weight)) {
    const unit = log.weightUnit ?? '(unit unknown)';
    return sets
      .map(
        ({ reps, weight }) => (reps ?? '—') + ' × ' + (weight === null ? 'bodyweight' : weight + ' ' + unit),
      )
      .join(' · ');
  }
  return sets.map((set) => set.reps ?? '—').join(' / ') + ' reps';
}

function ExercisePlot({
  entries,
  metric,
  selectedId,
  onSelect,
}: {
  entries: Log[];
  metric: Metric;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const values = entries.map((log) => chartValue(log, metric));
  const numeric = values.filter((value) => value !== null);
  if (!numeric.length)
    return (
      <p className="tg-plot-empty">
        No {metric === 'reps' ? 'complete rep counts' : 'recorded weights in ' + metric} in these entries.
      </p>
    );
  const max = Math.max(...numeric);
  const min = Math.min(...numeric);
  const points = values.map((value, i) =>
    value === null
      ? null
      : {
          value,
          x: values.length > 1 ? (i / (values.length - 1)) * 100 : 50,
          y: max === min ? 50 : 83 - ((value - min) / (max - min)) * 66,
        },
  );
  return (
    <div className="tg-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {points.map((point, i) => {
          const prev = points[i - 1];
          return (
            prev &&
            point && (
              <line
                key={entries[i].id}
                x1={prev.x}
                y1={prev.y}
                x2={point.x}
                y2={point.y}
                stroke="var(--acid)"
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
              />
            )
          );
        })}
      </svg>
      {points.map(
        (point, i) =>
          point && (
            <button
              type="button"
              key={entries[i].id}
              style={{ left: point.x + '%', top: point.y + '%' }}
              aria-label={
                formatDate(entries[i].happenedOn) + ', ' + point.value + ' ' + metric + ', entry ' + (i + 1)
              }
              aria-pressed={selectedId === entries[i].id}
              onClick={() => onSelect(entries[i].id)}
            >
              <i />
            </button>
          ),
      )}
      <div className="tg-between tg-axis">
        <span>{shortDate(entries[0].happenedOn)}</span>
        {entries.length > 1 && <span>{shortDate(entries[entries.length - 1].happenedOn)}</span>}
      </div>
    </div>
  );
}

function ExerciseProgress({
  entries,
  titles,
  title,
  onChoose,
  onHistory,
}: {
  entries: Log[];
  titles: string[];
  title: string;
  onChoose: (title: string) => void;
  onHistory: (title: string) => void;
}) {
  const [chosen, setChosen] = useState<Metric | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const units = (['kg', 'lb'] as const).filter((unit) =>
    entries.some((log) => log.weightUnit === unit && exerciseValue(log, unit) !== null),
  );
  const latest = entries[entries.length - 1];
  const defaultMetric =
    latest.weightUnit && exerciseValue(latest, latest.weightUnit) !== null ? latest.weightUnit : 'reps';
  const metric = chosen && (chosen === 'reps' || units.includes(chosen)) ? chosen : defaultMetric;
  const entry = entries.find((log) => log.id === selected) ?? latest;
  const value = chartValue(entry, metric);
  const currentYear = today().slice(0, 4);
  const dateLabel = (date: string) => (date.startsWith(currentYear) ? shortDate(date) : formatDate(date));
  const count = entries.length === 1 ? '1 entry' : entries.length + ' entries';
  return (
    <>
      <section className="tg-graph tg-exercise-graph" aria-label="Exercise progress">
        <div className="tg-between">
          <div className="tg-graph-choice">
            <h2>
              {title}
              {titles.length > 1 && <CaretDown aria-hidden="true" size={16} />}
            </h2>
            {titles.length > 1 && (
              <select
                aria-label="Exercise to chart"
                value={title}
                onChange={(event) => {
                  setSelected(null);
                  setChosen(null);
                  onChoose(event.target.value);
                }}
              >
                {titles.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
          </div>
          <select
            aria-label="Exercise metric"
            value={metric}
            onChange={(event) => {
              const next = event.target.value as Metric;
              setChosen(next);
              if (chartValue(entry, next) === null) {
                setSelected(
                  entries
                    .slice()
                    .reverse()
                    .find((log) => chartValue(log, next) !== null)?.id ?? null,
                );
              }
            }}
          >
            {units.map((unit) => (
              <option key={unit} value={unit}>
                Top weight{units.length > 1 ? ' · ' + unit : ''}
              </option>
            ))}
            <option value="reps">Total reps</option>
          </select>
        </div>
        <div className="tg-big" role="status">
          <b>{value ?? '—'}</b> {metric} <span>· {dateLabel(entry.happenedOn)}</span>
        </div>
        <p className="tg-quiet">
          {entries.length === 6 && 'Latest '}
          {count} · {dateLabel(entries[0].happenedOn)}
          {entries.length > 1 && ' – ' + dateLabel(latest.happenedOn)}
        </p>
        <ExercisePlot entries={entries} metric={metric} selectedId={entry.id} onSelect={setSelected} />
        <div className="tg-between tg-readout" aria-live="polite">
          <span>
            {dateLabel(entry.happenedOn)} · {loadLabel(entry)}
          </span>
          <b>{repLabel(entry, true)}</b>
        </div>
      </section>
      <section className="tg-index">
        <div className="tg-between tg-section">
          <h2>{title} history</h2>
          <button type="button" className="tg-simple" onClick={() => onHistory(title)}>
            View all <ArrowRight size={17} />
          </button>
        </div>
        {entries
          .slice()
          .reverse()
          .map((log) => (
            <button
              type="button"
              key={log.id}
              onClick={() => setSelected(log.id)}
              aria-pressed={entry.id === log.id}
            >
              <span>{dateLabel(log.happenedOn)}</span>
              <b>{loadLabel(log)}</b>
              <span>{repLabel(log)}</span>
              <ArrowUpRight size={17} />
            </button>
          ))}
      </section>
    </>
  );
}

export function WorkoutProgress({
  listId,
  workouts,
  logs,
  aliases,
  onHistory,
}: {
  listId: string;
  workouts: WorkoutSession[];
  logs: Log[];
  aliases: ExerciseAlias[];
  onHistory: (title: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const end = today();
  const recorded = logs.filter((log) => log.happenedOn <= end);
  const titles = exerciseDirectory(recorded, listId, aliases).map((exercise) => exercise.title);
  const title = selected && titles.includes(selected) ? selected : titles[0];
  const entries = title ? exerciseHistory(recorded, listId, title, workouts, aliases).slice(-6) : [];
  if (!workouts.length && !entries.length) return null;
  return (
    <div className="training-ui tg-graphs">
      <WeeklyProgress workouts={workouts.filter((workout) => workout.listId === listId)} end={end} />
      {entries.length ? (
        <ExerciseProgress
          entries={entries}
          titles={titles}
          title={title}
          onChoose={setSelected}
          onHistory={onHistory}
        />
      ) : (
        <section className="tg-graph">
          <h2>Exercise history</h2>
          <p className="tg-quiet">Save an exercise to see its recorded sets and reps here.</p>
        </section>
      )}
    </div>
  );
}
