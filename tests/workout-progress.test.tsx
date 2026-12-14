import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WorkoutProgress } from '../src/components/WorkoutProgress';
import { WorkoutCompletion } from '../src/components/WorkoutCompletion';
import type { Log, WorkoutSession } from '../src/shared/models';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 14, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function visit(id: string, patch: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id,
    listId: 'gym',
    status: 'finished',
    title: 'Upper body',
    happenedOn: '2026-12-14',
    createdAt: 10,
    updatedAt: 10,
    ...patch,
  };
}
function entry(id: string, patch: Partial<Log> = {}): Log {
  return {
    id,
    listId: 'gym',
    title: 'Bench press',
    itemId: null,
    happenedOn: '2026-12-14',
    workoutId: 'current',
    exercise: true,
    exerciseSets: [{ weight: 135, reps: 8 }],
    weightUnit: 'lb',
    amount: null,
    unit: '',
    sets: null,
    reps: null,
    hasPhoto: false,
    note: '',
    createdAt: 10,
    updatedAt: 10,
    ...patch,
  };
}
const groups = [{ id: 'alias', name: 'Bench press', aliases: ['BB press'] }];
const progress = { listId: 'gym', aliases: groups, onHistory: vi.fn() };

test('weekly bars count only finished visits in the selected rolling window, including separate visits on one day', () => {
  const workouts = [
    visit('first'),
    visit('second'),
    visit('active', { status: 'active' }),
    visit('future', { happenedOn: '2026-12-15' }),
    visit('other', { listId: 'other' }),
    visit('boundary', { happenedOn: '2026-11-17' }),
    visit('prior', { happenedOn: '2026-11-16' }),
    visit('twelfth', { happenedOn: '2026-09-22' }),
    visit('before', { happenedOn: '2026-09-21' }),
  ];
  render(<WorkoutProgress {...progress} workouts={workouts} logs={[]} />);
  const chart = screen.getByRole('region', { name: 'Workout progress' });
  expect(chart).toHaveTextContent('3 finished workouts');
  expect(chart).toHaveTextContent('1 in the previous 4 weeks');
  expect(within(chart).getAllByRole('button', { name: /Week ending/ })).toHaveLength(4);
  const first = within(chart).getByRole('button', { name: 'Week ending Nov 23, 2026, 1 finished workout' });
  fireEvent.click(first);
  expect(first).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: '12 weeks' }));
  expect(chart).toHaveTextContent('5 finished workouts');
  expect(chart).toHaveTextContent('1 in the previous 12 weeks');
  expect(within(chart).getAllByRole('button', { name: /Week ending/ })).toHaveLength(12);
  expect(
    within(chart).getByRole('button', { name: 'Week ending Dec 14, 2026, 2 finished workouts' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('exercise chart keeps visits in order and does not bridge units, bodyweight, missing reps or legacy sets', () => {
  const workouts = [visit('current', { createdAt: 200 }), visit('earlier', { createdAt: 100 })];
  const logs = [
    entry('latest', { createdAt: 20 }),
    entry('other', { listId: 'other' }),
    entry('future', { happenedOn: '2026-12-15' }),
    entry('earlier', {
      title: 'BB press',
      createdAt: 300,
      workoutId: 'earlier',
      exerciseSets: [{ weight: 100, reps: 10 }],
    }),
    entry('bodyweight', { happenedOn: '2026-12-13', exerciseSets: [{ weight: null, reps: 5 }] }),
    entry('zero', { happenedOn: '2026-12-12', exerciseSets: [{ weight: 0, reps: null }] }),
    entry('legacy', { happenedOn: '2026-12-11', exerciseSets: [], sets: 3, reps: 6 }),
    entry('metric', { weightUnit: 'kg', happenedOn: '2026-12-10' }),
    entry('older', { happenedOn: '2026-12-09' }),
    entry('row', { title: 'Seated row', exerciseSets: [{ weight: 100, reps: 4 }] }),
  ];
  const { container } = render(<WorkoutProgress {...progress} workouts={workouts} logs={logs} />);
  const points = () => container.querySelectorAll('.tg-plot button');
  expect(points()).toHaveLength(3);
  expect(points()[0]).toHaveAccessibleName('Dec 12, 2026, 0 lb, entry 3');
  expect(points()[1]).toHaveAccessibleName('Dec 14, 2026, 100 lb, entry 5');
  expect(points()[2]).toHaveAttribute('aria-pressed', 'true');
  expect(container.querySelectorAll('.tg-plot svg line')).toHaveLength(1);
  fireEvent.click(points()[1]);
  expect(container.querySelectorAll('.tg-index > button')[1]).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByLabelText('Exercise metric'), { target: { value: 'kg' } });
  expect(points()).toHaveLength(1);
  expect(points()[0]).toHaveAccessibleName('Dec 10, 2026, 135 kg, entry 1');
  fireEvent.change(screen.getByLabelText('Exercise metric'), { target: { value: 'reps' } });
  expect(points()).toHaveLength(4);
  expect(points()[1]).toHaveAccessibleName('Dec 13, 2026, 5 reps, entry 4');
  fireEvent.click(screen.getByRole('button', { name: 'View all' }));
  expect(progress.onHistory).toHaveBeenCalledWith('Bench press');
  fireEvent.change(screen.getByLabelText('Exercise to chart'), { target: { value: 'Seated row' } });
  expect(screen.getByRole('heading', { name: 'Seated row history' })).toBeVisible();
  expect(points()).toHaveLength(1);
});

test('finished recap expands saved sets and notes and distinguishes skipped or unlogged targets from repeats and extras', () => {
  const workout = visit('current', {
    plannedExercises: ['Bench press', 'Row', 'Fly'],
    skippedExercises: ['Fly'],
  });
  const logs = [
    entry('previous', {
      title: 'BB press',
      workoutId: null,
      happenedOn: '2026-12-10',
      exerciseSets: [{ weight: 135, reps: 7 }],
    }),
    entry('current', {
      exerciseSets: [
        { weight: 135, reps: 8 },
        { weight: 135, reps: 9 },
      ],
      note: 'Exact note.',
    }),
    entry('other', { listId: 'other' }),
    entry('repeat', { createdAt: 20, exerciseSets: [{ weight: 0, reps: 4 }] }),
    entry('extra', { title: 'Pull-up', exerciseSets: [{ weight: null, reps: null }] }),
  ];
  const onHistory = vi.fn();
  const { container } = render(
    <WorkoutCompletion
      workout={workout}
      workouts={[workout]}
      logs={logs}
      aliases={groups}
      headingRef={null}
      onReview={vi.fn()}
      onDismiss={vi.fn()}
      onHistory={onHistory}
    />,
  );
  expect(Array.from(container.querySelectorAll('dd'), (dd) => dd.textContent)).toEqual(['3', '4', '—']);
  expect(screen.getByText('1 of 3 logged')).toBeInTheDocument();
  expect(screen.getByText('Skipped')).toBeInTheDocument();
  expect(screen.getByText('Not logged')).toBeInTheDocument();
  expect(screen.getByText('135 lb × 9 reps')).toBeVisible();
  expect(screen.getByText(/Previous best at this weight/)).toHaveTextContent('7 reps on Dec 10, 2026');
  fireEvent.click(screen.getByRole('button', { name: 'Bench press 2 sets' }));
  expect(screen.getByText('Exact note.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Pull-up 1 set' }));
  expect(screen.getByText(/× Bodyweight/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'View progress for Bench press' }));
  expect(onHistory).toHaveBeenCalledWith('Bench press');
});

test('weight gaps stay unknown while rep counts and mixed sets keep their recorded values', () => {
  const logs = [
    entry('unknown', { happenedOn: '2026-12-12', weightUnit: undefined }),
    entry('mixed', {
      exerciseSets: [
        { weight: 0, reps: 4 },
        { weight: 40, reps: 5 },
        { weight: null, reps: 6 },
      ],
    }),
  ];
  const { container } = render(<WorkoutProgress {...progress} workouts={[visit('current')]} logs={logs} />);
  expect(container.querySelectorAll('.tg-plot button')).toHaveLength(1);
  expect(screen.getByRole('region', { name: 'Exercise progress' })).toHaveTextContent(
    '4 × 0 lb · 5 × 40 lb · 6 × bodyweight',
  );
  fireEvent.change(screen.getByLabelText('Exercise metric'), { target: { value: 'reps' } });
  expect(container.querySelectorAll('.tg-plot button')).toHaveLength(2);
  expect(screen.getByRole('button', { name: /15 reps, entry 2/ })).toHaveAttribute('aria-pressed', 'true');
});
