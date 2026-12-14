import { useListWindow } from '../hooks/useListWindow';
import { DialogSaveFooter } from './DialogSaveFooter';
import { ArrowRight, ArrowUpRight, CaretUp, X } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, RequestError } from '../api';
import { planEditorDraft, exerciseKey } from '../shared/activity-plans';
import { RoutineTargetsEditor } from './RoutineTargetsEditor';
import { SavedPlanReview } from './SavedPlanReview';
import { formatDate, today } from '../format';
import { useDraft } from '../hooks/useDraft';
import { usePageTitle } from '../hooks/usePageTitle';
import type { Log, WorkoutSession } from '../shared/models';
import { CurrentWorkout, WorkoutVisit } from './WorkoutVisit';
import { ConfirmDialog } from './ConfirmDialog';
import { ExerciseLineup } from './ExerciseLineup';
import { Thumb, workoutKind } from './TrainingArt';
import { WorkoutCompletion } from './WorkoutCompletion';
import { recordedWorkoutTotals } from '../shared/workout-summary';
import type { ExerciseAlias } from '../shared/activity-plans';
import '../activity-illustrations.css';
import '../workout-completion.css';

export function WorkoutSessions({
  listId,
  workouts,
  logs,
  visibleLogs,
  query,
  periodStart,
  sort,
  onAdd,
  onOpen,
  onSaveRoutine,
  creating,
  onCloseCreate,
  afterActive,
  aliases,
  onHistory,
  onShowAll,
  onDismissSummary,
  onProgress,
  onFocusChange,
  listName,
  initialActiveId,
}: {
  onProgress: () => void;
  onFocusChange: (focused: boolean) => void;
  listName: string;
  initialActiveId?: string;
  aliases: ExerciseAlias[];
  onHistory: (title: string) => void;
  onShowAll: () => void;
  onDismissSummary: () => void;
  afterActive?: ReactNode;
  creating: boolean;
  onCloseCreate: () => void;
  listId: string;
  workouts: WorkoutSession[];
  logs: Log[];
  visibleLogs: Log[];
  query: string;
  periodStart: string | null;
  sort: 'newest' | 'oldest' | 'name';
  onAdd: (workout: WorkoutSession, title?: string) => void;
  onSaveRoutine: (workout: WorkoutSession, entries: Log[]) => void;
  onOpen: (log: Log) => void;
}) {
  const client = useQueryClient();
  const [finishedId, setFinishedId] = useState<string | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const finishedHeading = useRef<HTMLHeadingElement>(null);
  const sessions = useRef<HTMLElement>(null);
  const [activeId, setActiveId] = useState<string | null>(initialActiveId ?? null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof api.updateWorkout>[1] }) =>
      api.updateWorkout(id, {
        ...patch,
        expectedRevision: workouts.find((workout) => workout.id === id)?.revision ?? 0,
      }),
    onSuccess: ({ workout }, { patch }) => {
      client.setQueryData<{ workouts: WorkoutSession[] }>(['workouts', listId], (current) => ({
        workouts: (current?.workouts ?? []).map((value) => (value.id === workout.id ? workout : value)),
      }));
      void client.invalidateQueries({ queryKey: ['workouts', listId] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
      if (patch.status === 'finished' && workout.status === 'finished') {
        setConfirmId(null);
        setActiveId(null);
        setFinishedId(workout.id);
      } else if (patch.status === 'active' && workout.status === 'active') {
        setExpandedId(null);
        setActiveId(workout.id);
      }
    },
  });
  const [editing, setEditing] = useState<WorkoutSession | null>(null);
  const entriesByWorkout = useMemo(() => {
    const groups = new Map<string, Log[]>();
    for (const log of logs)
      if (log.workoutId) {
        const entries = groups.get(log.workoutId) ?? [];
        entries.push(log);
        groups.set(log.workoutId, entries);
      }
    for (const entries of groups.values()) entries.sort((a, b) => a.createdAt - b.createdAt);
    return groups;
  }, [logs]);
  const visibleLogIds = new Set(visibleLogs.map((log) => log.id));
  const visibleWorkoutIds = new Set(visibleLogs.map((log) => log.workoutId));
  const filtered = workouts
    .filter(
      (workout) =>
        workout.status === 'active' ||
        ((!periodStart || workout.happenedOn >= periodStart) &&
          (!query.trim() ||
            workout.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) ||
            visibleWorkoutIds.has(workout.id) ||
            workout.plannedExercises?.some((name) =>
              name.toLowerCase().includes(query.trim().toLowerCase()),
            ))),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.title.localeCompare(b.title)
        : (sort === 'oldest' ? 1 : -1) *
          (a.happenedOn.localeCompare(b.happenedOn) || a.createdAt - b.createdAt),
    );
  const active = filtered.filter((workout) => workout.status === 'active');
  const past = filtered.filter((workout) => workout.status !== 'active');
  const pastScope = JSON.stringify([listId, query, periodStart, sort]);
  const pastWindow = useListWindow(
    pastScope,
    past.findIndex((workout) => workout.id === reviewId),
  );
  const selected = active.find((workout) => workout.id === activeId);
  const confirming = active.find((workout) => workout.id === confirmId);
  const selectedEntries = confirming ? (entriesByWorkout.get(confirming.id) ?? []) : [];
  const finishedWorkout = workouts.find(
    (workout) => workout.id === finishedId && workout.status === 'finished',
  );
  const focused = Boolean(selected || finishedWorkout);
  const focusedId = selected?.id ?? finishedWorkout?.id;
  const isFinished = Boolean(finishedWorkout);
  useLayoutEffect(() => {
    onFocusChange(focused);
    return () => {
      if (focused) onFocusChange(false);
    };
  }, [onFocusChange, focused]);
  useEffect(() => {
    if (!focusedId && !reviewId) return;
    const frame = requestAnimationFrame(() => {
      const target = isFinished
        ? finishedHeading.current
        : document.getElementById(`workout-heading-${focusedId ?? reviewId}`);
      if (!target || document.querySelector('dialog[open]')) return;
      target.focus({ preventScroll: true });
      (focusedId ? sessions.current : target)?.scrollIntoView?.({
        block: focusedId ? 'start' : 'center',
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
      if (reviewId) setReviewId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusedId, isFinished, reviewId, query, periodStart, sort, pastOpen]);

  const actions = {
    onEdit: setEditing,
    onSaveRoutine,
    onAdd,
    onOpen,
    saving: update.isPending,
    onSkip: (workout: WorkoutSession, names: string[]) =>
      update.mutate({ id: workout.id, patch: { skippedExercises: names } }),
  };
  function askToFinish(id: string) {
    update.reset();
    setConfirmId(id);
  }
  function dismiss() {
    setFinishedId(null);
    onDismissSummary();
  }
  const hasPast = workouts.some((workout) => workout.status !== 'active');
  const pendingCount = confirming
    ? (confirming.plannedExercises ?? []).filter(
        (name) =>
          !confirming.skippedExercises?.includes(name) &&
          !selectedEntries.some((entry) => exerciseKey(entry.title) === exerciseKey(name)),
      ).length
    : 0;
  const savedSets = recordedWorkoutTotals(selectedEntries).setCount;

  return (
    <section ref={sessions} className="tg-visits" aria-label="Workouts">
      {update.isError && !confirming && (
        <p className="form-error" role="alert">
          {update.error.message}
        </p>
      )}
      {finishedWorkout ? (
        <WorkoutCompletion
          workout={finishedWorkout}
          logs={logs}
          workouts={workouts}
          aliases={aliases}
          headingRef={finishedHeading}
          listName={listName}
          onProgress={onProgress}
          onHistory={onHistory}
          onDismiss={dismiss}
          onReview={() => {
            onShowAll();
            setFinishedId(null);
            setPastOpen(true);
            setExpandedId(finishedWorkout.id);
            setReviewId(finishedWorkout.id);
          }}
        />
      ) : selected ? (
        <WorkoutVisit
          key={selected.id}
          workout={selected}
          entries={entriesByWorkout.get(selected.id) ?? []}
          actions={actions}
          active={{
            listName,
            workouts,
            logs,
            aliases,
            onBack: () => {
              setActiveId(null);
              setReviewId(selected.id);
            },
            onFinish: () => askToFinish(selected.id),
          }}
        />
      ) : (
        <>
          {active.map((workout, i) => (
            <CurrentWorkout
              key={workout.id}
              workout={workout}
              entries={entriesByWorkout.get(workout.id) ?? []}
              workouts={workouts}
              onProgress={onProgress}
              showWeek={i === 0}
              onAdd={onAdd}
              onResume={() => setActiveId(workout.id)}
              onFinish={() => askToFinish(workout.id)}
              saving={update.isPending}
            />
          ))}
          {hasPast && (
            <div className="tg-between tg-section training-ui">
              <h2>{pastOpen ? 'Past workouts' : 'Recent workouts'}</h2>
              <button
                type="button"
                className="tg-simple"
                aria-expanded={pastOpen}
                onClick={() => {
                  setPastOpen(!pastOpen);
                  setExpandedId(null);
                }}
              >
                {pastOpen ? 'Show recent' : 'View all'}
                {pastOpen ? <CaretUp /> : <ArrowRight size={17} />}
              </button>
            </div>
          )}
          {pastOpen && afterActive}
          {hasPast && (
            <div className="tg-feed training-ui">
              {!past.length && <p className="tg-empty">No past workouts match these filters.</p>}
              {past.slice(0, pastOpen ? pastWindow.count : 3).map((workout) => {
                const entries = entriesByWorkout.get(workout.id) ?? [];
                const open = expandedId === workout.id;
                const { setCount } = recordedWorkoutTotals(entries);
                return (
                  <article className="tg-past" key={workout.id}>
                    <button
                      type="button"
                      id={`workout-heading-${workout.id}`}
                      className="tg-post"
                      aria-expanded={open}
                      onClick={() => setExpandedId(open ? null : workout.id)}
                    >
                      <Thumb kind={workoutKind(workout.title)} />
                      <span>
                        <strong>{workout.title}</strong>
                        <small>
                          {entries.length} {entries.length === 1 ? 'exercise' : 'exercises'} · {setCount}{' '}
                          {setCount === 1 ? 'set' : 'sets'}
                        </small>
                      </span>
                      <time className="tg-time" dateTime={workout.happenedOn}>
                        {workout.happenedOn.slice(0, 4) === today().slice(0, 4)
                          ? formatDate(workout.happenedOn).split(',')[0]
                          : formatDate(workout.happenedOn)}
                      </time>
                      {open ? <CaretUp size={19} /> : <ArrowUpRight size={19} />}
                    </button>
                    {open && (
                      <WorkoutVisit
                        workout={workout}
                        entries={entries}
                        actions={actions}
                        history={{
                          visibleLogIds,
                          query: query.trim().toLowerCase(),
                          onReopen: () => update.mutate({ id: workout.id, patch: { status: 'active' } }),
                        }}
                      />
                    )}
                  </article>
                );
              })}
              {pastOpen && past.length > pastWindow.count && (
                <div className="archive-paging">
                  <p role="status">
                    Showing {pastWindow.count} of {past.length} past workouts
                  </p>
                  <button
                    type="button"
                    className="tg-outline"
                    onClick={() => {
                      setReviewId(past[pastWindow.count].id);
                      pastWindow.showMore();
                    }}
                  >
                    Show more workouts
                  </button>
                </div>
              )}
            </div>
          )}
          {!pastOpen && afterActive}
        </>
      )}
      {confirming && (
        <ConfirmDialog
          className="tg-confirm-workout"
          eyebrow={confirming.title}
          title="Finish workout?"
          description={`${selectedEntries.length} ${selectedEntries.length === 1 ? 'exercise' : 'exercises'} logged · ${savedSets} ${savedSets === 1 ? 'set' : 'sets'}`}
          cancelLabel="Go back"
          confirmLabel="Finish workout"
          pending={update.isPending}
          error={update.error?.message}
          onClose={() => {
            update.reset();
            setConfirmId(null);
          }}
          onConfirm={() => update.mutate({ id: confirming.id, patch: { status: 'finished' } })}
        >
          {pendingCount > 0 && (
            <p>
              {pendingCount} planned {pendingCount === 1 ? 'exercise remains' : 'exercises remain'} unlogged.
              Only saved sets count.
            </p>
          )}
        </ConfirmDialog>
      )}
      {(editing || creating) && (
        <WorkoutEditor
          key={editing?.id ?? 'new'}
          listId={listId}
          workout={editing}
          onCreated={(saved) => {
            setActiveId(saved.id);
            onAdd(saved);
          }}
          onClose={() => {
            setEditing(null);
            onCloseCreate();
          }}
        />
      )}
    </section>
  );
}

function WorkoutEditor({
  listId,
  workout,
  onCreated,
  onClose,
}: {
  listId: string;
  workout: WorkoutSession | null;
  onCreated: (workout: WorkoutSession) => void;
  onClose: () => void;
}) {
  usePageTitle(workout?.title || 'New workout');
  const dialog = useRef<HTMLDialogElement>(null),
    client = useQueryClient();
  const initial = {
    targets: workout?.targets ?? [],
    revision: workout?.revision ?? 0,
    frozen: false,
    title: workout?.title ?? '',
    happenedOn: workout?.happenedOn ?? today(),
    exercises: (workout?.plannedExercises ?? []).join('\n'),
  };
  const draft = useDraft(
    `workout:${listId}:${workout?.id ?? 'new'}`,
    initial,
    (value): value is typeof initial => planEditorDraft.safeParse(value).success,
  );
  const { form: storedForm, setForm } = draft;
  const form = { ...initial, ...storedForm };
  const legacyDraft = !!workout && !('revision' in storedForm);
  const [discard, setDiscard] = useState(false),
    [confirmRemove, setConfirmRemove] = useState(false);
  const changed = JSON.stringify(form) !== JSON.stringify(initial);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  function refresh() {
    for (const key of [
      ['workouts', listId],
      ['logs', listId],
      ['list', listId],
      ['lists'],
      ['overview'],
      ['patterns'],
    ])
      void client.invalidateQueries({ queryKey: key });
  }
  const save = useMutation({
    mutationFn: () => {
      if (!workout) draft.checkpoint({ ...form, frozen: true });
      return workout
        ? api.updateWorkout(workout.id, {
            targets: form.targets,
            expectedRevision: form.revision,
            title: form.title,
            happenedOn: form.happenedOn,
            plannedExercises: form.exercises
              .split('\n')
              .map((name) => name.trim())
              .filter(Boolean),
          })
        : api.createWorkout(
            listId,
            { title: form.title, happenedOn: form.happenedOn },
            draft.operationId.current,
          );
    },
    onError: (error) => {
      if (error instanceof RequestError && (error.status === 400 || error.code === 'PLAN_CHANGED'))
        setForm((current) => ({ ...current, frozen: false }));
    },
    onSuccess: ({ workout: saved }) => {
      draft.clear();
      refresh();
      dialog.current?.close();
      if (!workout) onCreated(saved);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteWorkout(workout!.id, form.revision),
    onSuccess: () => {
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
      className="editor-dialog workout-editor-dialog"
      ref={dialog}
      aria-labelledby="workout-editor-title"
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
            <p className="overline">{workout ? 'WORKOUT DETAIL' : 'NEW WORKOUT'}</p>
            <h2 id="workout-editor-title">{workout ? 'Edit workout' : 'One visit. Your exercises.'}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close workout" onClick={close}>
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
              This pending save is fixed. Retry it exactly to avoid creating another workout.
            </p>
          )}
          <fieldset className="plan-editor-fields" disabled={save.isPending || form.frozen}>
            <label>
              Name <span className="optional">optional</span>
              <input
                autoFocus
                maxLength={80}
                placeholder="Push day, Saturday gym…"
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
              />
            </label>
            <label>
              When
              <input
                type="date"
                required
                value={form.happenedOn}
                onChange={(event) => setForm({ ...form, happenedOn: event.target.value })}
              />
            </label>
            {workout && (
              <>
                <label>
                  This visit’s lineup
                  <textarea
                    rows={4}
                    maxLength={5000}
                    value={form.exercises}
                    onChange={(event) => setForm({ ...form, exercises: event.target.value })}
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
                <p className="exercise-helper">
                  One name per line. Swap a name or reorder it here. Your saved routine and logged exercises
                  stay intact.
                </p>
              </>
            )}
            {workout && (
              <p className="exercise-helper">Changing the date also moves every exercise in this workout.</p>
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
              disabled={save.isPending || legacyDraft || (Boolean(workout) && !changed)}
            >
              {save.isPending ? 'Saving…' : workout ? 'Save workout' : 'Create workout'}
            </button>
          </DialogSaveFooter>
        </form>
        {workout && (
          <SavedPlanReview
            current={form}
            disabled={save.isPending || form.frozen}
            read={async () => {
              const result = await api.workouts(listId),
                saved = result.workouts.find((value) => value.id === workout.id);
              if (!saved)
                throw new Error('This workout is no longer available. Your draft stays here for copying.');
              return {
                title: saved.title,
                happenedOn: saved.happenedOn,
                exercises: (saved.plannedExercises ?? []).join('\n'),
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
        {workout && (
          <button className="text-danger" type="button" onClick={() => setConfirmRemove(true)}>
            Remove workout grouping
          </button>
        )}
        {confirmRemove && (
          <ConfirmDialog
            eyebrow="REMOVE GROUPING"
            title="Remove this workout grouping?"
            description="Your exercise entries, sets, notes and photos will stay in this activity list without a workout."
            confirmLabel="Remove grouping"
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
            description="Changes to this workout draft will be lost."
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
