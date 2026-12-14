import { DialogSaveFooter } from './DialogSaveFooter';
import { ArrowRight, ArrowsDownUp, CaretRight, PencilSimple, Plus, Timer, X } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, RequestError } from '../api';
import { exerciseKey, planEditorDraft, targetSummary, type RoutineTarget } from '../shared/activity-plans';
import { RoutineTargetsEditor } from './RoutineTargetsEditor';
import { SavedPlanReview } from './SavedPlanReview';
import { today } from '../format';
import { useDraft } from '../hooks/useDraft';
import type { WorkoutRoutine, WorkoutSession } from '../shared/models';
import { ConfirmDialog } from './ConfirmDialog';
import { ExerciseLineup } from './ExerciseLineup';
import { GymArt, Thumb, workoutKind } from './TrainingArt';
import { RoutineOrder } from './RoutineOrder';
import '../routine-detail.css';

export type RoutineDraft = {
  title: string;
  exercises: string[];
  targets?: RoutineTarget[];
};
export function WorkoutRoutines({
  listId,
  seed,
  onCloseSeed,
  onStarted,
}: {
  listId: string;
  seed: RoutineDraft | null;
  onCloseSeed: () => void;
  onStarted: (workout: WorkoutSession) => void;
}) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['routines', listId], queryFn: () => api.routines(listId) });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<WorkoutRoutine | null>(null);
  const [starting, setStarting] = useState<WorkoutRoutine | null>(null);
  const [creating, setCreating] = useState(false);
  const routines = query.data?.routines ?? [];
  const selected = routines.find((item) => item.id === selectedId) ?? routines[0];
  useEffect(() => {
    setSelectedId(null);
    setEditing(null);
    setStarting(null);
    setCreating(false);
  }, [listId]);
  function close() {
    setEditing(null);
    setStarting(null);
    setCreating(false);
    onCloseSeed();
  }
  function saved(routine: WorkoutRoutine) {
    client.setQueryData<{ routines: WorkoutRoutine[] }>(['routines', listId], (data) => {
      const current = data?.routines ?? [];
      return {
        routines: current.some((row) => row.id === routine.id)
          ? current.map((row) => (row.id === routine.id ? routine : row))
          : [routine, ...current],
      };
    });
    setSelectedId(routine.id);
  }
  return (
    <section aria-label="Routines">
      <div className="training-ui">
        <div className="tg-between tg-routineHead">
          <h2>My routines</h2>
          <button type="button" className="tg-simple" onClick={() => setCreating(true)}>
            <Plus size={17} /> New routine
          </button>
        </div>
        {query.isPending && <p className="loading-line">Loading routines…</p>}
        {query.isError && (
          <p className="error-banner" role="alert">
            Couldn't load routines.{' '}
            <button type="button" onClick={() => void query.refetch()}>
              Try again
            </button>
          </p>
        )}
        {query.data?.routines.length === 0 && (
          <p className="tg-quiet">Name the routine, add exercises, then start a workout when you need it.</p>
        )}
        {selected && (
          <div className="tg-routines">
            <div className="tg-stack" role="group" aria-label="Select a routine">
              {routines.map((routine) => (
                <button
                  key={routine.id}
                  type="button"
                  aria-label={routine.title}
                  aria-pressed={routine.id === selected.id}
                  onClick={() => setSelectedId(routine.id)}
                >
                  <Thumb kind={workoutKind(routine.title)} />
                  <span>
                    <strong>{routine.title}</strong>
                    <small>{exerciseCount(routine)}</small>
                  </span>
                  <CaretRight size={17} />
                </button>
              ))}
            </div>
            <RoutinePlan
              key={selected.id}
              routine={selected}
              number={routines.indexOf(selected) + 1}
              onStart={() => setStarting(selected)}
              onEdit={() => setEditing(selected)}
              onSave={saved}
            />
          </div>
        )}
      </div>
      {(editing || starting || creating || seed) && (
        <RoutineEditor
          key={editing?.id ?? starting?.id ?? 'new'}
          listId={listId}
          routine={editing ?? starting}
          starting={Boolean(starting)}
          seed={seed}
          onClose={close}
          onStarted={onStarted}
          onSaved={saved}
        />
      )}
    </section>
  );
}

function exerciseCount(routine: WorkoutRoutine) {
  return routine.exercises.length + (routine.exercises.length === 1 ? ' exercise' : ' exercises');
}

function RoutinePlan({
  routine,
  number,
  onStart,
  onEdit,
  onSave,
}: {
  routine: WorkoutRoutine;
  number: number;
  onStart: () => void;
  onEdit: () => void;
  onSave: (routine: WorkoutRoutine) => void;
}) {
  const [reordering, setReordering] = useState(false);
  const reorderButton = useRef<HTMLButtonElement>(null);
  const kind = workoutKind(routine.title);
  const byName = new Map(routine.targets?.map((target) => [exerciseKey(target.exercise), target]));
  const targets = routine.exercises.map((name) => byName.get(exerciseKey(name)));
  const sets = targets.reduce((total, target) => total + (target?.sets ?? 0), 0);
  const commonRest = targets.every((target) => target?.restSeconds === targets[0]?.restSeconds)
    ? targets[0]?.restSeconds
    : null;
  function finishOrder() {
    setReordering(false);
    requestAnimationFrame(() => reorderButton.current?.focus());
  }
  return (
    <article className="tg-plan" data-kind={kind} aria-label={routine.title}>
      <div className="tg-planTitle">
        <div aria-live="polite">
          <span className="tg-mono">Routine {String(number).padStart(2, '0')}</span>
          <h2>{routine.title}</h2>
          <p>
            {exerciseCount(routine)}
            {sets > 0 && (
              <>
                {' '}
                · {sets} {sets === 1 ? 'set' : 'sets'}
              </>
            )}
          </p>
        </div>
        <GymArt kind={kind} />
      </div>
      <div className="tg-planBody">
        {reordering ? (
          <RoutineOrder routine={routine} onSave={onSave} onClose={finishOrder} />
        ) : (
          <>
            <div className="tg-between routine-order-head">
              <h3>Exercise order</h3>
              <div className="tg-flex">
                {routine.exercises.length > 1 && (
                  <button
                    type="button"
                    className="tg-simple"
                    ref={reorderButton}
                    onClick={() => setReordering(true)}
                  >
                    <ArrowsDownUp size={17} />
                    Reorder
                  </button>
                )}
                <button
                  type="button"
                  className="tg-icon"
                  aria-label={`Edit routine ${routine.title}`}
                  title="Edit routine"
                  onClick={onEdit}
                >
                  <PencilSimple size={18} />
                </button>
              </div>
            </div>
            {routine.exercises.map((name, index) => (
              <div className="tg-planItem" key={name}>
                <span className="tg-mono">{String(index + 1).padStart(2, '0')}</span>
                <strong>{name}</strong>
                {targets[index] && <RoutineGoal target={targets[index]} sharedRest={commonRest != null} />}
              </div>
            ))}
            <div className="tg-between tg-planEnd">
              {commonRest != null && (
                <span className="tg-quiet">
                  <Timer size={18} />
                  {commonRest}s rest
                </span>
              )}
              <button
                type="button"
                className="tg-btn"
                aria-label={`Start workout from ${routine.title}`}
                onClick={onStart}
              >
                Start workout <ArrowRight size={17} />
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  );
}

function RoutineGoal({ target, sharedRest }: { target: RoutineTarget; sharedRest: boolean }) {
  const { sets, reps } = target;
  const compact = sets !== null && reps !== null;
  const details = targetSummary({
    ...target,
    sets: compact ? null : sets,
    reps: compact ? null : reps,
    restSeconds: sharedRest ? null : target.restSeconds,
  });
  if (!compact && !details && !target.note) return null;
  return (
    <span className="routine-goal">
      {compact && (
        <>
          {sets} × {reps}
          <span className="tg-hide"> reps</span>
          {details && ' · '}
        </>
      )}
      {details}
      {target.note && <small>{target.note}</small>}
    </span>
  );
}

function RoutineEditor({
  onSaved,
  listId,
  routine,
  starting,
  seed,
  onClose,
  onStarted,
}: {
  listId: string;
  onSaved: (routine: WorkoutRoutine) => void;
  routine: WorkoutRoutine | null;
  starting: boolean;
  seed: RoutineDraft | null;
  onClose: () => void;
  onStarted: (workout: WorkoutSession) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    client = useQueryClient();
  const initial = {
    targets: routine?.targets ?? seed?.targets ?? [],
    revision: routine?.revision ?? 0,
    frozen: false,
    title: routine?.title ?? seed?.title ?? '',
    exercises: (routine?.exercises ?? seed?.exercises ?? []).join('\n'),
    happenedOn: today(),
  };
  const draft = useDraft(
    `routine:${listId}:${routine?.id ?? 'new'}:${starting ? 'start' : 'edit'}`,
    initial,
    (value): value is typeof initial => planEditorDraft.safeParse(value).success,
  );
  const { form: storedForm, setForm } = draft;
  const form = { ...initial, ...storedForm };
  const legacyDraft = !!routine && !('revision' in storedForm);
  const [discard, setDiscard] = useState(false),
    [confirmRemove, setConfirmRemove] = useState(false);
  const changed = JSON.stringify(form) !== JSON.stringify(initial);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  function refresh() {
    for (const key of [['routines', listId], ['workouts', listId], ['list', listId], ['lists'], ['overview']])
      void client.invalidateQueries({ queryKey: key });
  }
  const save = useMutation({
    mutationFn: async () => {
      if (!routine || starting) draft.checkpoint({ ...form, frozen: true });
      if (starting) {
        return api.createWorkout(
          listId,
          {
            title: form.title,
            happenedOn: form.happenedOn,
            routineId: routine!.id,
            expectedRoutineRevision: form.revision,
          },
          draft.operationId.current,
        );
      }
      const body = {
        targets: form.targets,
        expectedRevision: form.revision,
        title: form.title,
        exercises: form.exercises
          .split('\n')
          .map((name) => name.trim())
          .filter(Boolean),
      };
      return routine
        ? api.updateRoutine(routine.id, body)
        : api.createRoutine(listId, body, draft.operationId.current);
    },
    onError: (error) => {
      if (error instanceof RequestError && (error.status === 400 || error.code === 'PLAN_CHANGED'))
        setForm((current) => ({ ...current, frozen: false }));
    },
    onSuccess: (result) => {
      draft.clear();
      dialog.current?.close();
      if ('workout' in result) {
        const { workout } = result;
        client.setQueryData<{ workouts: WorkoutSession[] }>(['workouts', listId], (data) => ({
          workouts: [workout, ...(data?.workouts ?? []).filter((row) => row.id !== workout.id)],
        }));
        onStarted(workout);
      } else onSaved(result.routine);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteRoutine(routine!.id, form.revision),
    onSuccess: () => {
      draft.clear();
      refresh();
      dialog.current?.close();
    },
  });
  function close() {
    if (save.isPending || remove.isPending) return;
    if (changed) setDiscard(true);
    else dialog.current?.close();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (legacyDraft || save.isPending) return;
    save.mutate();
  }
  return (
    <dialog
      ref={dialog}
      className="editor-dialog workout-editor-dialog"
      aria-labelledby="routine-editor-title"
      onClose={(event) => {
        event.stopPropagation();
        if (!dialog.current?.open) onClose();
      }}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
    >
      <div className="editor-inner">
        <div className="editor-head">
          <div>
            <p className="overline">
              {starting ? 'FROM ROUTINE' : routine ? 'ROUTINE DETAIL' : 'NEW ROUTINE'}
            </p>
            <h2 id="routine-editor-title">
              {starting ? 'Start a fresh visit' : routine ? 'Edit routine' : 'Your usual lineup'}
            </h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close routine" onClick={close}>
            <X size={22} />
          </button>
        </div>
        <form className="editor-form record-form" onSubmit={submit}>
          {legacyDraft && (
            <p className="draft-state">
              This older draft has no saved revision. Check the saved plan before using its current version;
              your draft stays available for copying.
            </p>
          )}
          {draft.status && (
            <p className="draft-state" role="status">
              {draft.status}
            </p>
          )}
          {form.frozen && (
            <p className="draft-state">
              This pending save is fixed. Retry it exactly; do not start another copy while its result is
              uncertain.
            </p>
          )}
          <fieldset className="plan-editor-fields" disabled={save.isPending || form.frozen}>
            <label>
              Name
              <input
                required
                autoFocus
                maxLength={80}
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="Push day, Leg day…"
              />
            </label>
            {starting ? (
              <>
                <label>
                  When
                  <input
                    required
                    type="date"
                    value={form.happenedOn}
                    onChange={(event) => setForm({ ...form, happenedOn: event.target.value })}
                  />
                </label>
                <p className="exercise-helper">{form.exercises.split('\n').join(' · ')}</p>
                {!!form.targets.length && (
                  <ul className="plan-target-readout">
                    {form.targets.map((target) => (
                      <li key={target.exercise}>
                        <strong>{target.exercise}</strong>
                        <span>{targetSummary(target)}</span>
                        {target.note && <p>{target.note}</p>}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="exercise-helper">Sets start blank. Last time stays available for reference.</p>
              </>
            ) : (
              <>
                <label>
                  Exercises
                  <textarea
                    required
                    rows={6}
                    maxLength={5000}
                    value={form.exercises}
                    onChange={(event) => setForm({ ...form, exercises: event.target.value })}
                    placeholder={'Bench press\nShoulder press\nTriceps extension'}
                    aria-label="Exercises"
                    aria-describedby="routine-exercise-help"
                  />
                </label>
                <ExerciseLineup
                  value={form.exercises}
                  onChange={(exercises) => setForm({ ...form, exercises })}
                />
                <RoutineTargetsEditor
                  exercises={form.exercises
                    .split('\n')
                    .map((name) => name.trim())
                    .filter(Boolean)}
                  value={form.targets}
                  onChange={(targets) => setForm({ ...form, targets })}
                />
                <p id="routine-exercise-help" className="exercise-helper">
                  One exercise per line, in the order you want to log them. Up to 40 unique names.
                </p>
                {routine && (
                  <p className="exercise-helper">
                    Changes apply to future visits. Existing workouts keep their exercise list.
                  </p>
                )}
              </>
            )}
          </fieldset>

          <DialogSaveFooter>
            {save.isError && (
              <p className="form-error" role="alert">
                {save.error.message}
              </p>
            )}
            <button
              className="button button-accent"
              disabled={save.isPending || legacyDraft || (Boolean(routine) && !starting && !changed)}
            >
              {save.isPending ? 'Saving…' : starting ? 'Start workout' : 'Save routine'}
            </button>
          </DialogSaveFooter>
        </form>
        {routine && (
          <SavedPlanReview
            current={form}
            disabled={save.isPending || form.frozen}
            read={async () => {
              const result = await api.routines(listId),
                saved = result.routines.find((value) => value.id === routine.id);
              if (!saved)
                throw new Error('This routine is no longer available. Your draft stays here for copying.');
              return {
                title: starting ? form.title : saved.title,
                happenedOn: form.happenedOn,
                exercises: saved.exercises.join('\n'),
                targets: saved.targets ?? [],
                revision: saved.revision ?? 0,
                frozen: false,
              };
            }}
            onUse={(next) => {
              setForm(next);
              save.reset();
            }}
          />
        )}
        {routine && !starting && (
          <button type="button" className="text-danger" onClick={() => setConfirmRemove(true)}>
            Delete routine
          </button>
        )}
        {confirmRemove && (
          <ConfirmDialog
            eyebrow="DELETE ROUTINE"
            title="Delete this routine?"
            description="Existing workouts and exercise entries will stay. This saved exercise list will be removed."
            confirmLabel="Delete routine"
            pending={remove.isPending}
            error={remove.isError ? remove.error.message : undefined}
            onConfirm={() => remove.mutate()}
            onClose={() => setConfirmRemove(false)}
          />
        )}
        {discard && (
          <ConfirmDialog
            eyebrow="DISCARD CHANGES"
            title="Leave without saving?"
            description={
              form.frozen
                ? 'An earlier save may already exist. This removes its device retry copy. Check the routine or workout directory before creating another.'
                : 'Changes to this draft will be lost.'
            }
            cancelLabel="Keep editing"
            confirmLabel="Discard changes"
            onConfirm={() => {
              draft.clear();
              dialog.current?.close();
            }}
            onClose={() => setDiscard(false)}
          />
        )}
      </div>
    </dialog>
  );
}
