import { CopySimple, Plus, X } from '@phosphor-icons/react';
import type { LogInput } from '../api';
import { formatDate } from '../format';
import type { ExerciseSet, Log } from '../shared/models';
import { formatActivityMetric } from '../shared/workouts';

type SetFields = Pick<LogInput, 'exerciseSets' | 'weightUnit'>;

function PreviousSet({ set, unit }: { set: ExerciseSet; unit: Log['weightUnit'] }) {
  return (
    <span className="tg-previousSet">
      {set.reps ?? '—'} ×{' '}
      {set.weight === null ? (
        <small>bodyweight</small>
      ) : (
        <>
          {set.weight}
          <small> {unit || 'unit unknown'}</small>
        </>
      )}
    </span>
  );
}

export function ExerciseSetFields({
  form,
  setForm,
  previous,
  workout,
  onCopy,
}: {
  form: SetFields;
  setForm: (value: SetFields) => void;
  previous: Log | null;
  workout: boolean;
  onCopy: () => void;
}) {
  const sets = form.exerciseSets ?? [];
  const last = sets.at(-1);
  const unit = form.weightUnit ?? 'kg';
  const prior = previous?.exerciseSets ?? [];
  const previousMetrics = previous && formatActivityMetric({ ...previous, exerciseSets: [] });
  const missingUnit = !previous?.weightUnit && prior.some((set) => set.weight !== null);

  function change(index: number, field: keyof ExerciseSet, value: string) {
    setForm({
      ...form,
      exerciseSets: sets.map((set, i) =>
        i === index ? { ...set, [field]: value === '' ? null : Number(value) } : set,
      ),
    });
  }

  return (
    <fieldset className="exercise-sets training-ui" aria-label="Exercise sets">
      <div className="tg-between tg-entryHead">
        <h2>Sets</h2>
        {workout ? (
          <div className="tg-switch" role="group" aria-label="Weight unit">
            {(['lb', 'kg'] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={unit === value}
                onClick={() => setForm({ ...form, weightUnit: value })}
              >
                {value}
              </button>
            ))}
          </div>
        ) : (
          <select
            aria-label="Weight unit"
            value={unit}
            onChange={(event) => setForm({ ...form, weightUnit: event.target.value as 'kg' | 'lb' })}
          >
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
        )}
      </div>
      {sets.length > 0 && (
        <div className="tg-setGrid tg-colnames" aria-hidden="true">
          <span>Set</span>
          <span>Last time</span>
          <span>Reps</span>
          <span>Weight ({unit})</span>
          <span />
        </div>
      )}
      {sets.map((set, index) => (
        <div className="exercise-set-row tg-setGrid tg-data" key={index}>
          <b>
            <span className="sr-only">Set </span>
            {index + 1}
          </b>
          {prior[index] ? (
            <PreviousSet set={prior[index]} unit={previous?.weightUnit} />
          ) : (
            <span className="tg-quiet">—</span>
          )}
          <input
            aria-label={`Set ${index + 1} reps`}
            inputMode="numeric"
            type="number"
            required
            min="1"
            max="10000"
            step="1"
            placeholder="—"
            value={set.reps ?? ''}
            onChange={(event) => change(index, 'reps', event.target.value)}
          />
          <input
            aria-label={`Set ${index + 1} weight in ${unit}`}
            inputMode="decimal"
            type="number"
            min="0"
            max="100000"
            step="any"
            placeholder="—"
            value={set.weight ?? ''}
            onChange={(event) => change(index, 'weight', event.target.value)}
          />
          <button
            type="button"
            className="tg-icon"
            aria-label={`Remove set ${index + 1}`}
            onClick={() => setForm({ ...form, exerciseSets: sets.filter((_, i) => i !== index) })}
          >
            <X size={18} />
          </button>
        </div>
      ))}
      <div className="tg-between tg-editRows">
        <button
          type="button"
          className="tg-simple"
          disabled={sets.length >= 100}
          onClick={() =>
            setForm({
              ...form,
              exerciseSets: [...sets, last ? { ...last } : { reps: null, weight: null }],
            })
          }
        >
          <Plus size={16} /> {!workout && last?.reps ? 'Duplicate last set' : 'Add set'}
        </button>
        {prior.length > 0 && !missingUnit && (
          <button type="button" className="tg-simple tg-copy-sets" onClick={onCopy}>
            <CopySimple size={17} />
            {workout ? 'Copy last time' : 'Use previous sets'}
          </button>
        )}
      </div>
      <div className="tg-guide">
        {previous ? (
          <details className="tg-previous" aria-label="Previous exercise">
            <summary>Last visit · {formatDate(previous.happenedOn)}</summary>
            {previousMetrics && <p>{previousMetrics}</p>}
            {prior.length > 0 && (
              <ol aria-label="Previous sets">
                {prior.map((set, i) => (
                  <li key={i}>
                    <PreviousSet set={set} unit={previous.weightUnit} />
                  </li>
                ))}
              </ol>
            )}
            {!prior.length && !previousMetrics && <p>No individual sets recorded.</p>}
            {missingUnit && <p>The original weight unit is missing. Enter weights in the selected unit.</p>}
          </details>
        ) : (
          <span>No previous sets.</span>
        )}
        <span>{sets.length ? 'Blank weight means bodyweight.' : 'No individual sets entered.'}</span>
      </div>
      <p className="tg-guide">
        {sets.length > 0 && sets.every((set) => set.reps !== null)
          ? `${sets.length} ${sets.length === 1 ? 'set' : 'sets'} · ${sets.reduce((sum, set) => sum + (set.reps ?? 0), 0)} reps`
          : 'For time or distance only, remove blank sets and add named measurements in More details.'}
      </p>
    </fieldset>
  );
}
