import { ArrowDown, ArrowUp, Check } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, RequestError } from '../api';
import { useDraft } from '../hooks/useDraft';
import type { WorkoutRoutine } from '../shared/models';
import { routineInput } from '../shared/validation';

const orderSchema = routineInput.pick({ exercises: true, expectedRevision: true }).required();

export function RoutineOrder({
  routine,
  onSave,
  onClose,
}: {
  routine: WorkoutRoutine;
  onSave: (routine: WorkoutRoutine) => void;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const initial = { exercises: routine.exercises, expectedRevision: routine.revision ?? 0 };
  const draft = useDraft(
    `routine:${routine.listId}:${routine.id}:order`,
    initial,
    (value): value is typeof initial => orderSchema.safeParse(value).success,
  );
  const { exercises, expectedRevision } = draft.form;
  const [announcement, setAnnouncement] = useState('');
  const stale =
    expectedRevision !== initial.expectedRevision ||
    exercises.length !== routine.exercises.length ||
    exercises.some((name) => !routine.exercises.includes(name));
  const changed = exercises.some((name, i) => name !== routine.exercises[i]);
  const save = useMutation({
    mutationFn: () =>
      api.updateRoutine(routine.id, { ...draft.form, title: routine.title, targets: routine.targets }),
    onSuccess: ({ routine: saved }) => {
      draft.clear();
      onSave(saved);
      for (const key of [['routines', routine.listId], ['list', routine.listId], ['lists'], ['overview']])
        void client.invalidateQueries({ queryKey: key });
      onClose();
    },
    onError: (error) => {
      if (error instanceof RequestError && error.code === 'PLAN_CHANGED')
        void client.invalidateQueries({ queryKey: ['routines', routine.listId] });
    },
  });
  function move(index: number, direction: 1 | -1, control: HTMLButtonElement) {
    const next = exercises.slice();
    const position = index + direction;
    [next[index], next[position]] = [next[position], next[index]];
    draft.setForm({ exercises: next, expectedRevision });
    // Reordering can move the focused button to an edge where its direction becomes disabled.
    requestAnimationFrame(() => {
      if (!control.isConnected) return;
      const nextControl = control.disabled
        ? control.parentElement?.querySelector<HTMLButtonElement>('button:enabled')
        : control;
      nextControl?.focus();
    });
    setAnnouncement(`${next[position]} moved to ${position + 1} of ${next.length}.`);
  }
  return (
    <>
      <div className="tg-between">
        <h3>Exercise order</h3>
        <button
          type="button"
          className="tg-simple"
          autoFocus
          disabled={save.isPending}
          onClick={() => {
            draft.clear();
            onClose();
          }}
        >
          Cancel
        </button>
      </div>
      {exercises.map((name, index) => (
        <div className="tg-planItem" key={name}>
          <span className="tg-mono">{String(index + 1).padStart(2, '0')}</span>
          <strong>{name}</strong>
          <div className="routine-order-controls">
            <button
              type="button"
              className="tg-icon"
              disabled={stale || save.isPending || index === 0}
              aria-label={`Move ${name} up`}
              onClick={(event) => move(index, -1, event.currentTarget)}
            >
              <ArrowUp size={18} />
            </button>
            <button
              type="button"
              className="tg-icon"
              disabled={stale || save.isPending || index === exercises.length - 1}
              aria-label={`Move ${name} down`}
              onClick={(event) => move(index, 1, event.currentTarget)}
            >
              <ArrowDown size={18} />
            </button>
          </div>
        </div>
      ))}
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {draft.status && <p className="routine-order-status">{draft.status}</p>}
      {stale ? (
        <p role="alert" className="form-error">
          This routine changed elsewhere. Cancel to see the saved order before trying again.
        </p>
      ) : (
        save.isError && (
          <p className="form-error" role="alert">
            {save.error.message}
          </p>
        )
      )}
      <div className="tg-between tg-planEnd">
        <button
          type="button"
          className="tg-btn"
          disabled={stale || !changed || save.isPending}
          onClick={() => save.mutate()}
        >
          <Check size={17} />
          {save.isPending ? 'Saving…' : 'Save order'}
        </button>
      </div>
    </>
  );
}
