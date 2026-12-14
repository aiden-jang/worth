import { exerciseHistory, exerciseImprovement, type ExerciseEvidence } from './exercise-history';
import { exerciseGroupKey, type ExerciseAlias } from './activity-plans';
import type { Log, WorkoutSession } from './models';

export type RecordedImprovement = NonNullable<ReturnType<typeof exerciseImprovement>> & {
  logId: string;
  title: string;
  happenedOn: string;
};

export interface HomeProgress extends RecordedImprovement {
  listId: string;
  listName: string;
  workoutId: string;
  workoutTitle: string;
}

export function recordedWorkoutTotals(entries: Pick<Log, 'exerciseSets'>[]) {
  const sets = entries.flatMap((log) => log.exerciseSets ?? []);
  const entriesWithoutSets = entries.filter((log) => !log.exerciseSets?.length).length;
  return {
    exerciseCount: entries.length,
    setCount: sets.length,
    reps:
      sets.length && !entriesWithoutSets && sets.every((set) => set.reps !== null)
        ? sets.reduce((sum, set) => sum + set.reps!, 0)
        : null,
    entriesWithoutSets,
  };
}

export function summarizeWorkout<T extends ExerciseEvidence>(
  workout: WorkoutSession,
  logs: T[],
  workouts: Pick<WorkoutSession, 'id' | 'createdAt'>[],
  aliases: ExerciseAlias[] = [],
) {
  const entries = logs
    .filter((log) => log.listId === workout.listId && log.workoutId === workout.id && !log.itemId)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const improvements = new Map<string, RecordedImprovement>();
  const histories = new Map<string, T[]>();
  const previousDates = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.exerciseSets?.length) continue;
    const key = exerciseGroupKey(entry.title, aliases);
    let history = histories.get(key);
    if (!history) {
      history = exerciseHistory(logs, workout.listId, entry.title, workouts, aliases);
      histories.set(key, history);
    }
    const index = history.findIndex((log) => log.id === entry.id);
    if (index < 0) continue;
    const throughEntry = history.slice(0, index + 1);
    const improvement = exerciseImprovement(throughEntry);
    if (!improvement) continue;
    const comparison = `${key}:${improvement.unit}:${improvement.weight}`;
    const previous = improvements.get(comparison);
    if (!previous || improvement.reps > previous.reps) {
      const prior = throughEntry.find(
        (log) =>
          log.weightUnit === improvement.unit &&
          log.exerciseSets?.some(
            (set) => set.weight === improvement.weight && set.reps === improvement.previous,
          ),
      );
      if (prior) previousDates.set(entry.id, prior.happenedOn);
      improvements.set(comparison, {
        ...improvement,
        logId: entry.id,
        title: entry.title,
        happenedOn: entry.happenedOn,
      });
    }
  }
  return {
    entries,
    previousDates,
    ...recordedWorkoutTotals(entries),
    improvements: [...improvements.values()],
  };
}
