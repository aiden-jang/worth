import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ActivityEditor } from '../src/components/ActivityEditor';
import { api } from '../src/api';
import type { Log, WorkoutSession } from '../src/shared/models';
import { blankRoutineTarget } from '../src/shared/activity-plans';

const dialogMethods = {
  showModal: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal'),
  close: Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close'),
};
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const [name, descriptor] of Object.entries(dialogMethods)) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});

test('editing exercise sets preserves the rest of the activity draft when saving', async () => {
  const record: Log = {
    id: 'log-1',
    listId: 'list-1',
    itemId: null,
    workoutId: null,
    title: 'Bench press',
    happenedOn: '2026-10-10',
    note: 'Keep my note',
    amount: 2,
    unit: 'minutes',
    sets: 3,
    reps: 8,
    exerciseSets: [{ reps: 10, weight: null }],
    weightUnit: 'kg',
    hasPhoto: false,
    createdAt: 1,
    updatedAt: 1,
  };
  const update = vi.spyOn(api, 'updateLog').mockResolvedValue({ log: record });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <ActivityEditor
        listId={record.listId}
        log={record}
        repeatLog={null}
        existingTitles={[]}
        logs={[record]}
        workouts={[]}
        initialWorkout={null}
        initialExercise=""
        workoutsLoading={false}
        onClose={() => {}}
        onNext={() => {}}
      />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText('Weight unit'), { target: { value: 'lb' } });
  fireEvent.change(screen.getByLabelText('Set 1 weight in lb'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Duplicate last set' }));
  fireEvent.change(screen.getByLabelText('Set 2 reps'), { target: { value: '6' } });
  fireEvent.change(screen.getByLabelText('Set 2 weight in lb'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith(
      record.id,
      expect.objectContaining({
        title: record.title,
        happenedOn: record.happenedOn,
        note: record.note,
        amount: 4,
        unit: 'minutes',
        sets: 3,
        reps: 8,
        weightUnit: 'lb',
        exerciseSets: [
          { reps: 10, weight: 0 },
          { reps: 6, weight: null },
        ],
      }),
    ),
  );
});

test('planned sets start blank and copying requires confirmation before replacing a workout draft', async () => {
  const workout: WorkoutSession = {
    id: 'workout',
    listId: 'list',
    status: 'active',
    title: 'Upper body',
    happenedOn: '2026-12-14',
    plannedExercises: ['Press', 'Row'],
    targets: [
      { ...blankRoutineTarget('Press'), sets: 3, reps: 10, weight: 55, weightUnit: 'lb', restSeconds: 75 },
    ],
    createdAt: 2,
    updatedAt: 2,
  };
  const previous: Log = {
    id: 'previous',
    listId: 'list',
    itemId: null,
    workoutId: null,
    exercise: true,
    title: 'Press',
    amount: null,
    unit: '',
    sets: null,
    reps: null,
    hasPhoto: false,
    note: 'Previous note',
    happenedOn: '2026-12-10',
    createdAt: 1,
    updatedAt: 1,
    exerciseSets: [
      { reps: 8, weight: 0 },
      { reps: 7, weight: null },
    ],
    weightUnit: 'kg',
  };
  const saved: Log = {
    ...previous,
    id: 'new',
    workoutId: workout.id,
    happenedOn: workout.happenedOn,
    note: 'New note',
  };
  const create = vi.spyOn(api, 'createLog').mockResolvedValue({ log: saved });
  vi.spyOn(api, 'updateLog').mockResolvedValue({ log: saved });
  const onNext = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <ActivityEditor
        listId={workout.listId}
        log={null}
        repeatLog={null}
        existingTitles={['Press']}
        logs={[previous]}
        workouts={[workout]}
        initialWorkout={workout}
        initialExercise="Press"
        workoutsLoading={false}
        onClose={() => {}}
        onNext={onNext}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByLabelText('Set 1 reps')).toHaveValue(null);
  expect(screen.getByLabelText('Set 1 weight in lb')).toHaveValue(null);
  expect(screen.getByRole('button', { name: 'Save exercise' })).toBeDisabled();
  expect(screen.getByLabelText('Planned target')).toHaveTextContent('55 lb');
  expect(screen.getByLabelText('75 seconds ready')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Set 1 reps'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
  fireEvent.change(screen.getByLabelText('Private note optional'), { target: { value: 'New note' } });
  fireEvent.click(screen.getByRole('button', { name: 'Copy last time' }));
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByLabelText('Set 1 reps')).toHaveValue(5);
  fireEvent.click(screen.getByRole('button', { name: 'Copy last time' }));
  fireEvent.click(screen.getByRole('button', { name: 'Use previous sets' }));
  expect(screen.getByLabelText('Set 1 reps')).toHaveValue(8);
  expect(screen.getByLabelText('Set 1 weight in kg')).toHaveValue(0);
  expect(screen.getByLabelText('Set 2 weight in kg')).toHaveValue(null);
  expect(screen.getByLabelText('Private note optional')).toHaveValue('New note');
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('Continue to next exercise after saving'));
  fireEvent.click(screen.getByRole('button', { name: 'Save exercise' }));
  await waitFor(() => expect(onNext).toHaveBeenCalledWith(workout, 'Row'));
  expect(create).toHaveBeenCalledWith(
    'list',
    expect.objectContaining({
      title: 'Press',
      weightUnit: 'kg',
      exerciseSets: previous.exerciseSets,
      happenedOn: workout.happenedOn,
      workoutId: workout.id,
      note: 'New note',
    }),
    expect.any(String),
  );
});
