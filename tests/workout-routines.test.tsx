import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { api, RequestError } from '../src/api';
import { WorkoutRoutines } from '../src/components/WorkoutRoutines';
import { blankRoutineTarget } from '../src/shared/activity-plans';
import type { WorkoutRoutine } from '../src/shared/models';

const plan: WorkoutRoutine = {
  id: 'warmup',
  listId: 'activity-1',
  revision: 3,
  title: 'Warm up',
  exercises: ['Walk', 'Standing row', 'Stretch'],
  targets: [
    { ...blankRoutineTarget('Standing   Row'), sets: 3, reps: 8, weight: 0, restSeconds: 45 },
    {
      ...blankRoutineTarget('Walk'),
      distance: 1.5,
      distanceUnit: 'mi',
      note: 'Take the short route.',
      restSeconds: 45,
    },
    { ...blankRoutineTarget('Stretch'), durationSeconds: 120, restSeconds: 45 },
  ],
  createdAt: 10,
  updatedAt: 12,
};

const prototype = HTMLDialogElement.prototype;
const methods = {
  showModal: Object.getOwnPropertyDescriptor(prototype, 'showModal'),
  close: Object.getOwnPropertyDescriptor(prototype, 'close'),
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const [name, descriptor] of Object.entries(methods)) {
    if (descriptor) Object.defineProperty(prototype, name, descriptor);
    else Reflect.deleteProperty(prototype, name);
  }
  localStorage.clear();
});

function open(routines: WorkoutRoutine[] = [plan], onStarted = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'routine-owner' } });
  client.setQueryData(['routines', plan.listId], { routines });
  render(
    <QueryClientProvider client={client}>
      <WorkoutRoutines listId={plan.listId} seed={null} onCloseSeed={vi.fn()} onStarted={onStarted} />
    </QueryClientProvider>,
  );
  return client;
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

test('selection keeps each target with its exercise, including zero, measurements and common rest', () => {
  open([plan, { ...plan, id: 'other', title: 'Free swim', exercises: ['Swim'], targets: [] }]);
  const detail = screen.getByRole('article', { name: plan.title });
  expect(detail).toHaveTextContent('3 exercises · 3 sets');
  expect(detail).toHaveTextContent('3 × 8 reps · 0 kg');
  expect(detail).toHaveTextContent('1.5 mi');
  expect(detail).toHaveTextContent('Take the short route.');
  expect(detail).toHaveTextContent('120s duration');
  expect(within(detail).getAllByText('45s rest')).toHaveLength(1);
  click('Free swim');
  expect(screen.getByRole('button', { name: 'Free swim' })).toHaveAttribute('aria-pressed', 'true');
  const swim = screen.getByRole('article', { name: 'Free swim' });
  expect(swim).toHaveTextContent('1 exercise');
  expect(swim).not.toHaveTextContent(/sets|rest|45s|kg/);
  expect(within(swim).queryByRole('button', { name: 'Reorder' })).toBeNull();
});

test('reordering persists only on Save order and keeps plans and revision intact', async () => {
  const reordered = { ...plan, exercises: ['Standing row', 'Walk', 'Stretch'], revision: 4 };
  vi.spyOn(api, 'routines').mockResolvedValue({ routines: [reordered] });
  const update = vi.spyOn(api, 'updateRoutine').mockResolvedValue({ routine: reordered });
  open();
  click('Reorder');
  click('Move Walk down');
  expect(screen.getByRole('status')).toHaveTextContent('Walk moved to 2 of 3.');
  click('Cancel');
  expect(update).not.toHaveBeenCalled();
  click('Reorder');
  expect(screen.getByRole('button', { name: 'Move Walk up' })).toBeDisabled();
  click('Move Standing row up');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Move Standing row down' })).toHaveFocus());
  click('Save order');
  await screen.findByRole('button', { name: 'Reorder' });
  expect(update).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledWith(plan.id, {
    expectedRevision: 3,
    title: plan.title,
    exercises: reordered.exercises,
    targets: plan.targets,
  });
  expect(screen.getByRole('article')).toHaveTextContent(/01Standing row3 × 8 reps · 0 kg02Walk1.5 mi/);
  expect(Object.keys(localStorage)).toEqual([]);
});

test('an interrupted reorder restores the draft without changing the saved routine', () => {
  const update = vi.spyOn(api, 'updateRoutine');
  open();
  click('Reorder');
  click('Move Walk down');
  cleanup();
  open();
  expect(screen.getByRole('article')).toHaveTextContent('01Walk1.5 mi');
  click('Reorder');
  expect(screen.getByText('Draft restored from this device.')).toBeVisible();
  expect(screen.getByRole('article')).toHaveTextContent('01Standing row02Walk');
  expect(update).not.toHaveBeenCalled();
});

test('keeps a failed order visible for review and prevents overwriting a newer plan', async () => {
  vi.spyOn(api, 'routines').mockResolvedValue({
    routines: [{ ...plan, revision: 4, title: 'Updated plan' }],
  });
  const update = vi
    .spyOn(api, 'updateRoutine')
    .mockRejectedValue(new RequestError(409, 'PLAN_CHANGED', 'Changed elsewhere'));
  open();
  click('Reorder');
  click('Move Stretch up');
  click('Save order');
  await screen.findByText(/Cancel to see the saved order/);
  expect(screen.getByRole('button', { name: 'Save order' })).toBeDisabled();
  expect(screen.getByRole('article')).toHaveTextContent('02Stretch03Standing row');
  click('Cancel');
  expect(screen.getByRole('article', { name: 'Updated plan' })).toHaveTextContent('02Standing row');
  expect(update).toHaveBeenCalledTimes(1);
});

test('starting a routine opens the returned visit once, even when the cache already received the same visit', async () => {
  Object.defineProperties(prototype, {
    showModal: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = false;
      },
    },
  });
  const started = vi.fn();
  const client = open([plan], started);
  const visit = {
    id: 'visit',
    title: 'Today',
    happenedOn: '2026-12-14',
    listId: plan.listId,
    createdAt: 1,
    updatedAt: 1,
  };
  client.setQueryData(['workouts', plan.listId], { workouts: [visit] });
  const create = vi.spyOn(api, 'createWorkout').mockResolvedValue({ workout: visit });
  vi.spyOn(api, 'routines').mockResolvedValue({ routines: [plan] });
  click('Start workout from Warm up');
  const dialog = screen.getByRole('dialog', { name: 'Start a fresh visit' });
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: visit.title } });
  fireEvent.change(within(dialog).getByLabelText('When'), { target: { value: visit.happenedOn } });
  click('Start workout');
  await waitFor(() => expect(started).toHaveBeenCalledWith(visit));
  expect(create).toHaveBeenCalledWith(
    plan.listId,
    { title: visit.title, happenedOn: visit.happenedOn, routineId: plan.id, expectedRoutineRevision: 3 },
    expect.any(String),
  );
  expect(client.getQueryData(['workouts', plan.listId])).toEqual({ workouts: [visit] });
});
