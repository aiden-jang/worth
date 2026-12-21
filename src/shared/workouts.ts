import type { Log } from './models';

export function formatActivityMetric(
  log: Pick<Log, 'exerciseSets' | 'weightUnit' | 'measurements' | 'amount' | 'unit' | 'sets' | 'reps'>,
): string {
  const measurements = (log.measurements ?? []).map(
    (value) => `${value.name}: ${value.value}${value.unit ? ` ${value.unit}` : ''}`,
  );
  if (log.exerciseSets?.length) {
    const weights = log.exerciseSets.flatMap((set) => (set.weight === null ? [] : [set.weight]));
    const totalReps = log.exerciseSets.reduce((sum, set) => sum + (set.reps ?? 0), 0);
    const low = Math.min(...weights),
      high = Math.max(...weights);
    const weight = weights.length
      ? `${low === high ? low : `${low}–${high}`} ${log.weightUnit ?? 'kg'}${weights.length < log.exerciseSets.length ? ' + bodyweight' : ''}`
      : 'bodyweight';
    return [
      `${log.exerciseSets.length} ${log.exerciseSets.length === 1 ? 'set' : 'sets'} · ${totalReps} ${totalReps === 1 ? 'rep' : 'reps'} · ${weight}`,
      ...measurements,
    ].join(' · ');
  }
  const parts = [];
  if (log.amount !== null) parts.push(`${log.amount}${log.unit ? ` ${log.unit}` : ''}`);
  if (log.sets !== null && log.reps !== null)
    parts.push(
      `${log.sets} ${log.sets === 1 ? 'set' : 'sets'} × ${log.reps} ${log.reps === 1 ? 'rep' : 'reps'}`,
    );
  return [...parts, ...measurements].join(' · ');
}
