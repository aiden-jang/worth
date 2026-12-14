import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { WorkoutSessions } from '../src/components/WorkoutSessions';
import { today } from '../src/format';
import { blankRoutineTarget } from '../src/shared/activity-plans';
import type { Log, WorkoutSession } from '../src/shared/models';

const visit: WorkoutSession = {
  id: 'visit',
  listId: 'gym',
  title: 'Press',
  happenedOn: today(),
  status: 'active',
  createdAt: 20,
  updatedAt: 20,
  revision: 1,
  plannedExercises: ['Bench press', 'Seated row', 'Pulldown'],
  targets: [{ ...blankRoutineTarget('Seated row'), sets: 3, reps: 8, weight: 0, weightUnit: 'lb' }],
};
const entry: Log = {
  id: 'log',
  listId: 'gym',
  title: 'Bench   Press',
  exercise: true,
  happenedOn: visit.happenedOn,
  workoutId: visit.id,
  exerciseSets: [
    { weight: null, reps: 10 },
    { weight: 0, reps: 9 },
  ],
  weightUnit: 'kg',
  createdAt: 21,
  updatedAt: 21,
  itemId: null,
  amount: null,
  unit: '',
  sets: null,
  reps: null,
  note: '',
  hasPhoto: false,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function open(workouts: WorkoutSession[], logs: Log[], query = '') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const queryKey = ['workouts', visit.listId];
  client.setQueryData(['me'], { user: { id: 'owner' } });
  client.setQueryData(queryKey, { workouts });
  const handlers = {
    onFocusChange: vi.fn(),
    onProgress: vi.fn(),
    onAdd: vi.fn(),
    onOpen: vi.fn(),
    onSaveRoutine: vi.fn(),
    onHistory: vi.fn(),
    onShowAll: vi.fn(),
    onCloseCreate: vi.fn(),
    onDismissSummary: vi.fn(),
  };
  function Sessions() {
    const { data } = useQuery<{ workouts: WorkoutSession[] }>({ queryKey, enabled: false });
    return (
      <WorkoutSessions
        {...handlers}
        listId={visit.listId}
        listName="Gym"
        creating={false}
        workouts={data!.workouts}
        logs={logs}
        visibleLogs={query ? [] : logs}
        query={query}
        sort="newest"
        periodStart={null}
        aliases={[{ id: 'row', name: 'Seated row', aliases: ['Cable row'] }]}
      />
    );
  }
  render(
    <QueryClientProvider client={client}>
      <Sessions />
    </QueryClientProvider>,
  );
  return handlers;
}

function button(name: string | RegExp) {
  return screen.getByRole('button', { name });
}

test('a filtered active visit still uses the next unsaved exercise and a true earlier visit for comparison', async () => {
  const earlier = { ...visit, id: 'earlier', status: 'finished' as const, createdAt: 10 };
  const later = { ...earlier, id: 'later', createdAt: 30 };
  const row = {
    ...entry,
    id: 'prior',
    title: 'Cable row',
    workoutId: earlier.id,
    exerciseSets: [{ weight: 45, reps: 7 }],
  };
  const handlers = open(
    [later, visit, earlier],
    [row, { ...row, id: 'other', workoutId: later.id, exerciseSets: [{ weight: 60, reps: 9 }] }, entry],
    'unrelated',
  );
  expect(screen.getByRole('article', { name: 'Press' })).toHaveTextContent(
    '1 of 3 exercises logged · 2 sets',
  );
  expect(screen.getByText('2 finished')).toBeVisible();
  expect(screen.getByText('1 in progress')).toBeVisible();
  expect(button(/Up next Seated row Log exercise in Press/i)).toBeVisible();
  fireEvent.click(button('Resume workout'));
  expect(handlers.onFocusChange).toHaveBeenLastCalledWith(true);
  const heading = screen.getByRole('heading', { level: 1, name: 'Press' });
  await waitFor(() => expect(heading).toHaveFocus());
  expect(screen.getByText('7 reps · 45 kg')).toBeVisible();
  expect(screen.queryByText('9 reps · 60 kg')).toBeNull();
  const next = button(/Up next Seated row .*Log exercise in Press/i);
  expect(next).toHaveTextContent('Up next');
  expect(next).toHaveTextContent('0 lb');
  fireEvent.click(next);
  expect(handlers.onAdd).toHaveBeenCalledWith(visit, 'Seated row');
  const done = button(/Bench Press .*Edit in Press/i);
  expect(done).toHaveTextContent('10 × Bodyweight · 9 × 0 kg');
  fireEvent.click(done);
  expect(handlers.onOpen).toHaveBeenCalledWith(entry);
  fireEvent.click(button('Back to Gym'));
  expect(handlers.onFocusChange).toHaveBeenLastCalledWith(false);
});

test('skipping and restoring update only the visit plan and preserve saved and repeated exercises', async () => {
  const skip = vi.spyOn(api, 'updateWorkout').mockImplementation(async (id, patch) => ({
    workout: {
      ...visit,
      id,
      skippedExercises: patch.skippedExercises,
      revision: patch.expectedRevision! + 1,
    },
  }));
  open([visit], [entry, { ...entry, id: 'repeat', createdAt: 22, exerciseSets: [{ weight: 10, reps: 6 }] }]);
  fireEvent.click(button('Resume workout'));
  expect(screen.getAllByRole('button', { name: /Bench Press .*Edit in Press/i })).toHaveLength(2);
  fireEvent.click(screen.getByText('Skip or restore'));
  fireEvent.click(button('Skip Seated row for this visit'));
  const restore = await screen.findByRole('button', { name: 'Restore Seated row for this visit' });
  expect(skip).toHaveBeenCalledWith(visit.id, { skippedExercises: ['Seated row'], expectedRevision: 1 });
  expect(button(/Up next Pulldown .*Log exercise in Press/i)).toHaveTextContent('Up next');
  fireEvent.click(restore);
  await waitFor(() =>
    expect(button(/Up next Seated row .*Log exercise in Press/i)).toHaveTextContent('Up next'),
  );
  expect(skip).toHaveBeenLastCalledWith(visit.id, { skippedExercises: [], expectedRevision: 2 });
});

test('recent history opens on demand, focuses newly revealed rows and reopens the selected visit', async () => {
  const past = Array.from({ length: 53 }, (_, i): WorkoutSession => ({
    ...visit,
    id: 'past' + i,
    title: 'Visit ' + i,
    status: 'finished',
    createdAt: 100 - i,
  }));
  const update = vi
    .spyOn(api, 'updateWorkout')
    .mockResolvedValue({ workout: { ...past[50], status: 'active' } });
  open(past, []);
  const posts = () => document.querySelectorAll('article');
  expect(posts()).toHaveLength(3);
  fireEvent.click(button('View all'));
  expect(posts()).toHaveLength(50);
  fireEvent.click(screen.getByText('Show more workouts'));
  expect(posts()).toHaveLength(53);
  const next = within(posts()[50]).getByRole('button');
  await waitFor(() => expect(next).toHaveFocus());
  fireEvent.click(next);
  expect(next).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(within(posts()[50]).getByRole('button', { name: 'Reopen workout' }));
  await screen.findByRole('heading', { name: 'Visit 50', level: 1 });
  expect(update).toHaveBeenCalledWith('past50', { status: 'active', expectedRevision: 1 });
}, 15_000);

test('finishing a partial visit confirms only recorded sets and distinguishes skipped exercises', async () => {
  const dialog = HTMLDialogElement.prototype;
  const originals = Object.getOwnPropertyDescriptors(dialog);
  Object.assign(dialog, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
  try {
    const current = { ...visit, skippedExercises: ['Pulldown'] };
    const update = vi
      .spyOn(api, 'updateWorkout')
      .mockResolvedValue({ workout: { ...current, status: 'finished' } });
    open([current], [entry]);
    fireEvent.click(button('Finish workout'));
    const confirm = screen.getByRole('dialog', { name: 'Finish workout?' });
    expect(confirm).toHaveTextContent('1 exercise logged · 2 sets');
    expect(confirm).toHaveTextContent('1 planned exercise remains unlogged');
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Finish workout' }));
    const finished = await screen.findByRole('region', { name: 'Workout finished.' });
    expect(update).toHaveBeenCalledWith('visit', { status: 'finished', expectedRevision: 1 });
    expect(finished).toHaveTextContent('Not logged');
    expect(finished).toHaveTextContent('Skipped');
    fireEvent.click(within(finished).getByRole('button', { name: 'Review workout' }));
    const post = screen.getByRole('button', { name: /Press.*1 exercise/ });
    await waitFor(() => expect(post).toHaveFocus());
    expect(post).toHaveAttribute('aria-expanded', 'true');
  } finally {
    cleanup();
    for (const method of ['showModal', 'close'] as const) {
      if (originals[method]) Object.defineProperty(dialog, method, originals[method]);
      else Reflect.deleteProperty(dialog, method);
    }
  }
});
