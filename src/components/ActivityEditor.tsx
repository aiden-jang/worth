import { DialogSaveFooter } from './DialogSaveFooter';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  ArrowLeft,
  Barbell,
  Check,
  ClockCounterClockwise,
  NotePencil,
  Trash,
  X,
} from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type LogInput } from '../api';
import { activityMeasurements, exerciseKey, targetSummary } from '../shared/activity-plans';
import { ActivityMeasurements, LegacyActivityMeasurements } from './ActivityMeasurements';
import { ExerciseSetFields } from './ExerciseSetFields';
import { formatDate, today } from '../format';
import { useConnection } from '../hooks/useConnection';
import { useDraft } from '../hooks/useDraft';
import { useDraftPhoto } from '../hooks/useDraftPhoto';
import { isLogDraft } from '../shared/drafts';
import type { Log, WorkoutSession } from '../shared/models';
import { preparePhoto } from '../shared/photos';
import { previousExercise } from '../shared/workouts';
import { ConfirmDialog } from './ConfirmDialog';
import { DraftPhoto } from './DraftPhoto';
import { ExerciseHistory } from './ExerciseHistory';
import { PhotoControl } from './PhotoControl';
import { RestTimer } from './RestTimer';

export function ActivityEditor({
  listId,
  aliases = [],
  log,
  repeatLog,
  existingTitles,
  logs,
  workouts,
  initialWorkout,
  initialExercise,
  workoutsLoading,
  onClose,
  onNext,
}: {
  listId: string;
  aliases?: import('../shared/activity-plans').ExerciseAlias[];
  log: Log | null;
  repeatLog: Log | null;
  existingTitles: string[];
  logs: Log[];
  workouts: WorkoutSession[];
  initialWorkout: WorkoutSession | null;
  initialExercise: string;
  workoutsLoading: boolean;
  onClose: () => void;
  onNext: (workout: WorkoutSession, title: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const originalForm = log
    ? fromLog(log)
    : repeatLog
      ? { ...fromLog(repeatLog), workoutId: null, happenedOn: today(), note: '' }
      : initialWorkout
        ? {
            ...emptyLog(),
            title: initialExercise,
            exercise: true,
            workoutId: initialWorkout.id,
            happenedOn: initialWorkout.happenedOn,
            exerciseSets: [{ reps: null, weight: null }],
            weightUnit:
              initialWorkout.targets?.find(
                (target) => exerciseKey(target.exercise) === exerciseKey(initialExercise),
              )?.weightUnit ?? 'kg',
          }
        : emptyLog();
  const draft = useDraft<LogInput>(
    `log:${listId}:${log?.id ?? `new:${initialWorkout?.id ?? repeatLog?.id ?? 'blank'}:${initialExercise}`}`,
    originalForm,
    isLogDraft,
  );
  const { form, setForm } = draft;
  const [noteOpen, setNoteOpen] = useState(Boolean(form.note));
  const [contextOpen, setContextOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(
    Boolean(
      (form.note && !form.workoutId) ||
      form.measurements?.length ||
      form.amount !== null ||
      form.unit ||
      form.sets ||
      form.reps,
    ),
  );
  const unversionedDraft = Boolean(log && form.expectedRevision === undefined);
  const photoDraft = useDraftPhoto(
    `log:${listId}:${log?.id ?? `new:${initialWorkout?.id ?? repeatLog?.id ?? 'blank'}:${initialExercise}`}`,
  );
  const photo = photoDraft.file;
  const setPhoto = photoDraft.change;
  const online = useConnection();
  const [saveNext, setSaveNext] = useState(false);
  const [exerciseMode, setExerciseMode] = useState(Boolean(form.exercise || form.exerciseSets?.length));
  const [historyTitle, setHistoryTitle] = useState<string | null>(null);
  const [confirmingPrevious, setConfirmingPrevious] = useState(false);
  const activeWorkout =
    workouts.find((workout) => workout.id === form.workoutId) ??
    (form.workoutId === initialWorkout?.id ? initialWorkout : null);
  const previous = previousExercise(logs, {
    title: form.title,
    happenedOn: form.happenedOn,
    excludeId: log?.id,
    workoutId: form.workoutId,
    beforeCreatedAt: activeWorkout?.createdAt ?? log?.createdAt,
    workouts,
    aliases,
  });
  const plannedTarget = activeWorkout?.targets?.find(
    (target) => exerciseKey(target.exercise) === exerciseKey(form.title),
  );
  const workout = exerciseMode ? activeWorkout : null;
  const plan = workout?.plannedExercises ?? [];
  const position = plan.findIndex((title) => exerciseKey(title) === exerciseKey(form.title));
  function applyPrevious() {
    if (!previous?.exerciseSets?.length) return;
    setForm({
      ...form,
      exerciseSets: previous.exerciseSets.map((set) => ({ ...set })),
      weightUnit: previous.weightUnit ?? form.weightUnit,
    });
    setConfirmingPrevious(false);
  }
  const [confirmingActivity, setConfirmingActivity] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const hasLogChanges = JSON.stringify(form) !== JSON.stringify(originalForm);
  const hasUnsavedChanges = hasLogChanges || Boolean(photo);
  useModalDialog(dialog, () =>
    [...document.querySelectorAll<HTMLElement>('[data-log-id]')]
      .find((row) => row.dataset.logId === log?.id)
      ?.querySelector<HTMLElement>('button'),
  );
  useEffect(() => {
    if (!initialExercise) dialog.current?.querySelector<HTMLInputElement>('input[list]')?.focus();
  }, [initialExercise]);
  const save = useMutation({
    mutationFn: async () => {
      const input = cleanLogInput(form);
      if (log) input.expectedRevision = form.expectedRevision ?? log.revision ?? 0;
      const photoKey = photoDraft.operationId.current;
      const blob = photo ? await preparePhoto(photo) : null;
      const id = log?.id ?? draft.savedId.current;
      let result = id
        ? await api.updateLog(id, input)
        : await api.createLog(listId, input, draft.operationId.current);
      draft.rememberSaved(result.log.id);
      // A lost create response may have saved an older version of this draft.
      if (!id) result = await api.updateLog(result.log.id, input);
      if (blob) {
        const prepared = await photoDraft.freeze(blob, photoKey);
        const uploaded = await api.uploadPhoto('logs', result.log.id, prepared.file, prepared.key);
        result.log.hasPhoto = uploaded.hasPhoto;
      }
      return result;
    },
    onSuccess: ({ log: saved }) => {
      draft.clear();
      photoDraft.clear();
      void client.invalidateQueries({ queryKey: ['logs', listId] });
      void client.invalidateQueries({ queryKey: ['list', listId] });
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
      const next =
        saveNext && activeWorkout?.status === 'active'
          ? (activeWorkout.plannedExercises ?? []).find(
              (name) =>
                !(activeWorkout.skippedExercises ?? []).includes(name) &&
                exerciseKey(name) !== exerciseKey(saved.title) &&
                !logs.some(
                  (entry) =>
                    entry.workoutId === activeWorkout.id && exerciseKey(entry.title) === exerciseKey(name),
                ),
            )
          : undefined;
      client.setQueryData<{ logs: Log[] }>(['logs', listId], (current) => ({
        logs: [saved, ...(current?.logs ?? []).filter((entry) => entry.id !== saved.id)],
      }));
      if (next) {
        onNext(activeWorkout!, next);
      } else dialog.current?.close();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteLog(log!.id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['logs', listId] });
      void client.invalidateQueries({ queryKey: ['list', listId] });
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
      dialog.current?.close();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending || unversionedDraft) return;
    save.mutate();
  }

  function requestClose() {
    if (save.isPending || remove.isPending) return;
    if (hasUnsavedChanges) {
      setConfirmingDiscard(true);
      return;
    }
    dialog.current?.close();
  }

  const mode = (
    <div className="activity-mode" role="group" aria-label="Log type">
      <button
        type="button"
        aria-pressed={!exerciseMode}
        onClick={() => {
          if (form.exerciseSets?.some((set) => set.reps !== null || set.weight !== null)) {
            setConfirmingActivity(true);
            return;
          }
          setForm({ ...form, exercise: false, exerciseSets: [], workoutId: null });
          setExerciseMode(false);
        }}
      >
        Activity
      </button>
      <button
        type="button"
        aria-pressed={exerciseMode}
        onClick={() => {
          setExerciseMode(true);
          setForm({
            ...form,
            exercise: true,
            exerciseSets: form.exerciseSets?.length ? form.exerciseSets : [{ reps: null, weight: null }],
          });
        }}
      >
        Exercise
      </button>
    </div>
  );
  const titleInput = (
    <>
      <input
        required
        autoFocus={!log && !initialExercise}
        maxLength={120}
        value={form.title}
        list={`activity-titles-${listId}`}
        aria-label={exerciseMode ? 'Exercise' : 'What'}
        onChange={(event) => setForm({ ...form, title: event.target.value })}
        placeholder={workout ? 'Exercise name' : 'Evening run, haircut, bench press…'}
      />
      {existingTitles.length > 0 && (
        <datalist id={`activity-titles-${listId}`}>
          {Array.from(new Set(existingTitles))
            .sort()
            .map((title) => (
              <option key={title} value={title} />
            ))}
        </datalist>
      )}
    </>
  );
  const context = (
    <details
      className="record-extras activity-context"
      open={contextOpen}
      onToggle={(event) => setContextOpen(event.currentTarget.open)}
    >
      <summary>
        {exerciseMode ? 'Date and workout' : 'Date'}
        <span>
          {form.happenedOn === today() ? 'Today' : formatDate(form.happenedOn)}
          {activeWorkout ? ` · ${activeWorkout.title}` : ''}
        </span>
      </summary>
      <div className="activity-context-fields">
        {workout && mode}
        <label>
          When
          <input
            type="date"
            disabled={Boolean(form.workoutId)}
            required
            value={form.happenedOn}
            onInvalid={() => setContextOpen(true)}
            onChange={(event) => setForm({ ...form, happenedOn: event.target.value })}
          />
        </label>
        {exerciseMode && (
          <label>
            Workout <span className="optional">optional</span>
            <select
              value={form.workoutId ?? ''}
              disabled={workoutsLoading}
              onChange={(event) => {
                const chosen = workouts.find((workout) => workout.id === event.target.value);
                setForm({
                  ...form,
                  workoutId: chosen?.id ?? null,
                  happenedOn: chosen?.happenedOn ?? form.happenedOn,
                });
              }}
            >
              <option value="">No workout</option>
              {workouts.map((workout) => (
                <option key={workout.id} value={workout.id}>
                  {workout.title} · {formatDate(workout.happenedOn)}
                </option>
              ))}
            </select>
            {form.workoutId && (
              <span className="exercise-helper">
                Date follows this workout. Edit its date from the workout card.
              </span>
            )}
          </label>
        )}
      </div>
    </details>
  );
  const note = (
    <label>
      Private note <span className="optional">optional</span>
      <textarea
        rows={3}
        maxLength={4000}
        value={form.note}
        onChange={(event) => setForm({ ...form, note: event.target.value })}
        placeholder="Anything worth remembering?"
      />
    </label>
  );
  const extras = (
    <>
      <details
        className="record-extras"
        open={detailsOpen}
        onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
      >
        <summary>
          More details <span>optional</span>
        </summary>
        <div className="activity-context-fields">
          <ActivityMeasurements
            value={form.measurements ?? []}
            onChange={(measurements) => setForm({ ...form, measurements })}
            disabled={save.isPending}
          />
          <LegacyActivityMeasurements
            form={form}
            setForm={(fields) => setForm({ ...form, ...fields })}
            log={log}
            exerciseMode={exerciseMode}
          />
          {!workout && note}
        </div>
      </details>
      {!log && (
        <>
          <DraftPhoto file={photo} onChange={setPhoto} disabled={save.isPending} />
          {photoDraft.status && (
            <p className="draft-state" role="status">
              {photoDraft.status}
            </p>
          )}
        </>
      )}

      {!log && workout?.status === 'active' && (
        <label className="next-exercise-choice">
          <input type="checkbox" checked={saveNext} onChange={(event) => setSaveNext(event.target.checked)} />{' '}
          Continue to next exercise after saving
        </label>
      )}
    </>
  );
  const saveFooter = (
    <DialogSaveFooter className={workout ? 'training-ui tg-save tg-between' : ''}>
      {workout && (
        <button
          type="button"
          className="tg-simple"
          aria-expanded={noteOpen}
          onClick={() => {
            setNoteOpen(!noteOpen);
            if (!noteOpen)
              requestAnimationFrame(() =>
                dialog.current?.querySelector<HTMLTextAreaElement>('.tg-note textarea')?.focus(),
              );
          }}
        >
          <NotePencil size={19} />
          {noteOpen ? 'Hide note' : form.note ? 'Edit note' : 'Add note'}
        </button>
      )}
      {save.isError && (
        <p className="form-error" role="alert">
          {draft.savedId.current
            ? 'Record saved. Retry to finish saving changes or the photo; it will not create a duplicate. '
            : ''}
          {save.error.message}
        </p>
      )}
      <button
        className={workout ? 'tg-btn' : 'button button-accent'}
        disabled={
          !online ||
          unversionedDraft ||
          !photoDraft.ready ||
          !form.title.trim() ||
          save.isPending ||
          Boolean(log && !hasLogChanges) ||
          Boolean(workout && form.exerciseSets?.some(({ reps }) => reps === null)) ||
          Boolean(
            exerciseMode &&
            !form.exerciseSets?.length &&
            !(form.measurements?.length && activityMeasurements.safeParse(form.measurements).success),
          )
        }
      >
        {save.isPending ? 'Saving…' : log ? 'Save changes' : workout ? 'Save exercise' : 'Save log'}
        {workout && <Check size={18} />}
      </button>
    </DialogSaveFooter>
  );
  return (
    <dialog
      className={`editor-dialog activity-editor-dialog${exerciseMode ? ' set-entry' : ''}${workout ? ' workout-entry' : ''}`}
      aria-labelledby="activity-editor-title"
      ref={dialog}
      onClose={(event) => {
        event.stopPropagation();
        // Ignore close events queued by Strict Mode cleanup if the dialog reopened.
        if (!dialog.current?.open) onClose();
      }}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) requestClose();
      }}
    >
      <div className="editor-inner">
        {workout ? (
          <div className="tg-between training-ui tg-editorTop">
            <h2 className="sr-only" id="activity-editor-title">
              {log ? log.title : 'Log an exercise'}
            </h2>
            <button className="tg-back" type="button" onClick={requestClose}>
              <ArrowLeft size={17} /> {workout.title}
            </button>
            <button className="tg-icon" type="button" aria-label="Close" onClick={requestClose}>
              <X size={22} />
            </button>
          </div>
        ) : (
          <div className="editor-head">
            <div>
              <p className="overline">{log ? 'ACTIVITY DETAIL' : 'QUICK LOG'}</p>
              <h2 id="activity-editor-title">
                {log ? log.title : initialWorkout ? 'Log an exercise' : 'What happened?'}
              </h2>
            </div>
            <button className="icon-button" aria-label="Close" onClick={requestClose}>
              <X size={22} />
            </button>
          </div>
        )}
        <form
          className="editor-form record-form"
          onSubmit={submit}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !save.isPending) {
              event.preventDefault();
              event.currentTarget.requestSubmit();
            }
          }}
        >
          {draft.status && (
            <p className="draft-state" role="status">
              {draft.status}
            </p>
          )}
          {unversionedDraft && (
            <p className="draft-state">
              This older draft has no saved revision. Copy changes you want to keep, then close and discard
              this device draft to reload the saved entry.
            </p>
          )}

          {workout ? (
            <header className="training-ui tg-editorHeading">
              <div className="tg-between">
                {titleInput}
                {position >= 0 && (
                  <span className="tg-count tg-mono">
                    {String(position + 1).padStart(2, '0')} / {String(plan.length).padStart(2, '0')}
                  </span>
                )}
              </div>
              {plannedTarget && (
                <aside className="tg-target" aria-label="Planned target">
                  <p>Target · {targetSummary(plannedTarget) || 'No numeric target entered.'}</p>
                  {plannedTarget.note && <p>{plannedTarget.note}</p>}
                </aside>
              )}
            </header>
          ) : (
            <>
              {mode}
              <label>
                {exerciseMode ? 'Exercise' : 'What'}
                {titleInput}
              </label>
              {context}
            </>
          )}
          {exerciseMode ? (
            <div className={workout?.status === 'active' ? 'tg-session tg-logGrid' : 'tg-logGrid'}>
              <div className="tg-logging">
                <ExerciseSetFields
                  form={form}
                  setForm={(fields) => setForm({ ...form, ...fields })}
                  previous={previous}
                  workout={Boolean(workout)}
                  onCopy={() => {
                    if (form.exerciseSets?.some((set) => set.reps !== null || set.weight !== null))
                      setConfirmingPrevious(true);
                    else applyPrevious();
                  }}
                />
                <div className="tg-editorTools">
                  {workout && context}
                  {extras}
                  <div className="training-ui">
                    {exerciseMode && form.title.trim() && (
                      <button
                        type="button"
                        className="tg-simple training-history"
                        onClick={() => setHistoryTitle(form.title.trim())}
                      >
                        <ClockCounterClockwise size={18} /> View exercise history
                      </button>
                    )}
                  </div>
                  {workout && noteOpen && <div className="tg-note">{note}</div>}
                </div>
                {saveFooter}
              </div>
              {workout?.status === 'active' && (
                <div className="tg-clockRail training-ui" data-save-sticky-header>
                  <RestTimer
                    variant="training"
                    key={workout.id}
                    workoutId={workout.id}
                    plannedSeconds={plannedTarget?.restSeconds}
                  />
                  {previous && <PreviousTotals previous={previous} />}
                </div>
              )}
            </div>
          ) : (
            <>
              {extras}
              {saveFooter}
            </>
          )}
        </form>
        {log && (
          <details className="record-extras record-photo" open={log.hasPhoto}>
            <summary>
              Photo <span>optional · private</span>
            </summary>
            <PhotoControl kind="logs" id={log.id} hasPhoto={log.hasPhoto} version={log.updatedAt} />
          </details>
        )}
        {log && (
          <button
            className="text-danger"
            disabled={remove.isPending}
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash size={16} /> Delete log
          </button>
        )}
        {remove.isError && <p className="form-error">{remove.error.message}</p>}
        {log && confirmingDelete && (
          <ConfirmDialog
            eyebrow="DELETE LOG"
            title={`Delete ${log.title}?`}
            description="This moves this activity log and its private photo to Trash for 30 days."
            confirmLabel="Delete log"
            pending={remove.isPending}
            error={remove.isError ? remove.error.message : undefined}
            onConfirm={() => remove.mutate()}
            onClose={() => setConfirmingDelete(false)}
          />
        )}
        {historyTitle && (
          <ExerciseHistory
            aliases={aliases}
            key={historyTitle}
            listId={listId}
            title={historyTitle}
            logs={logs}
            workouts={workouts}
            onClose={() => setHistoryTitle(null)}
          />
        )}
        {confirmingPrevious && (
          <ConfirmDialog
            eyebrow="USE PREVIOUS SETS"
            title="Replace the current sets?"
            description="This copies the previous reps, weights and weight unit into this draft. Your workout, date and note stay intact."
            confirmLabel="Use previous sets"
            cancelLabel="Keep editing"
            onConfirm={applyPrevious}
            onClose={() => setConfirmingPrevious(false)}
          />
        )}
        {confirmingActivity && (
          <ConfirmDialog
            eyebrow="CHANGE LOG TYPE"
            title="Remove exercise sets?"
            description="Switching to Activity removes the exercise sets from this draft. Other measurements and notes stay intact."
            cancelLabel="Keep editing"
            confirmLabel="Use Activity"
            onConfirm={() => {
              setForm({ ...form, exercise: false, exerciseSets: [], workoutId: null });
              setExerciseMode(false);
              setConfirmingActivity(false);
            }}
            onClose={() => setConfirmingActivity(false)}
          />
        )}
        {confirmingDiscard && (
          <ConfirmDialog
            eyebrow="DISCARD CHANGES"
            title="Leave without saving?"
            description="Your changes to this private activity log will be lost."
            cancelLabel="Keep editing"
            confirmLabel="Discard changes"
            onConfirm={() => {
              draft.clear();
              photoDraft.clear();
              setConfirmingDiscard(false);
              dialog.current?.close();
            }}
            onClose={() => setConfirmingDiscard(false)}
          />
        )}
      </div>
    </dialog>
  );
}

function PreviousTotals({ previous }: { previous: Log }) {
  const sets = previous.exerciseSets ?? [];
  if (!sets.length) return null;
  const weight = sets[0].weight;
  const sameWeight = sets.every((set) => set.weight === weight);
  const missingReps = sets.some((set) => set.reps === null);
  return (
    <div className="tg-last">
      <div className="tg-between">
        <span className="tg-flex">
          <Barbell size={21} />
          Last time
        </span>
        <span>{formatDate(previous.happenedOn)}</span>
      </div>
      <strong>
        {missingReps
          ? 'Rep counts incomplete'
          : sets.reduce((sum, set) => sum + (set.reps ?? 0), 0) + ' total reps'}
      </strong>
      <p>
        {sets.length} {sets.length === 1 ? 'set' : 'sets'}{' '}
        {sameWeight
          ? weight === null
            ? '· bodyweight'
            : `at ${weight} ${previous.weightUnit ?? '(unit unknown)'}`
          : '· mixed weights'}
      </p>
    </div>
  );
}

function emptyLog(title = ''): LogInput {
  return {
    measurements: [],
    workoutId: null,
    exerciseSets: [],
    weightUnit: 'kg',
    itemId: null,
    title,
    happenedOn: today(),
    note: '',
    amount: null,
    unit: '',
    sets: null,
    reps: null,
  };
}

function fromLog(log: Log): LogInput {
  return {
    expectedRevision: log.revision ?? 0,
    exercise: log.exercise || Boolean(log.exerciseSets?.length),
    measurements: (log.measurements ?? []).map((measurement) => ({ ...measurement })),
    workoutId: log.workoutId ?? null,
    exerciseSets: (log.exerciseSets ?? []).map((set) => ({ ...set })),
    weightUnit: log.weightUnit ?? 'kg',
    itemId: null,
    title: log.title,
    happenedOn: log.happenedOn,
    note: log.note,
    amount: log.amount,
    unit: log.unit,
    sets: log.sets,
    reps: log.reps,
  };
}

function cleanLogInput(input: LogInput): LogInput {
  const parsed = activityMeasurements.safeParse(input.measurements ?? []);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check named measurements.');
  return {
    ...input,
    measurements: parsed.data,
    title: input.title.trim(),
    unit: input.unit.trim(),
    note: input.note.trim(),
  };
}
