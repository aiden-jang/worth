import { memoryFilter, type MemoryFilter, type MemoryPage, type MemoryRecord } from './memories';

type ReminderKind = 'favorite' | 'want' | 'experience' | 'anniversary';
export type HomeReminder = {
  kind: ReminderKind;
  record: MemoryRecord;
  filter: MemoryFilter;
  hasAnother: boolean;
  scope: string;
};
type Read = (filter: MemoryFilter) => Promise<MemoryPage>;
const order: ReminderKind[] = ['favorite', 'want', 'experience', 'anniversary'];

function shifted(date: string, days: number) {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function matches(kind: ReminderKind, record: MemoryRecord, filter: MemoryFilter) {
  if ((filter.from && record.date < filter.from) || (filter.to && record.date > filter.to)) return false;
  if (kind === 'favorite') return record.reaction === 'favorite' && !record.wantToTry;
  if (kind === 'want') return record.wantToTry === true;
  return record.kind === 'visit' || record.kind === 'unfiled-visit';
}

export async function loadHomeReminder(
  read: Read,
  date: string,
  seed: number,
  previous: HomeReminder | null,
  keepCurrent: boolean,
  categorySeed = 0,
  recentIds: readonly string[] = [],
): Promise<HomeReminder | null> {
  // A new day or a changed Recent list can change the eligible reminders.
  // An ordinary refresh of a larger pool only needs the displayed record.
  const scope = JSON.stringify([date, recentIds]);
  if (keepCurrent && previous?.hasAnother && previous.scope === scope) {
    const page = await read({ ...previous.filter, id: previous.record.id, offset: 0 });
    const record = page.records.find(
      (record) => record.id === previous.record.id && matches(previous.kind, record, previous.filter),
    );
    if (record) return { ...previous, record };
  }
  const anniversary = String(Number(date.slice(0, 4)) - 1) + date.slice(4);
  const filters = [
    memoryFilter.parse({ mode: 'saved', call: 'favorite', want: '0', to: shifted(date, -90) }),
    memoryFilter.parse({ mode: 'saved', want: '1' }),
    memoryFilter.parse({ mode: 'visits', experiences: '1', from: shifted(date, -30), to: date }),
  ];
  if (!date.endsWith('-02-29'))
    filters.push(
      memoryFilter.parse({ mode: 'visits', experiences: '1', from: anniversary, to: anniversary }),
    );
  const pages = await Promise.allSettled(
    filters.map(async (filter, index) => {
      let page = await read(filter);
      if (index === 0 && !page.total) {
        filter = { ...filter, to: '' };
        page = await read(filter);
      }
      return { kind: order[index], filter, page };
    }),
  );
  const available = pages.flatMap((result) =>
    result.status === 'fulfilled' && result.value.page.total ? [result.value] : [],
  );
  if (!available.length) {
    if (pages.some((result) => result.status === 'rejected'))
      throw new Error('Reminders couldn’t load. Try again.');
    return null;
  }
  const hasAnother = available.length > 1 || available[0].page.total > 1;
  if (keepCurrent && previous) {
    const current = available.find(({ kind }) => kind === previous.kind);
    if (current) {
      const { filter, page } = current;
      let record = page.records.find((entry) => entry.id === previous.record.id);
      if (!record && page.nextOffset !== null) {
        const exact = await read({ ...filter, id: previous.record.id, offset: 0 });
        record = exact.records.find((entry) => entry.id === previous.record.id);
      }
      if (record && matches(previous.kind, record, filter))
        return { kind: previous.kind, filter, record, hasAnother, scope };
    }
  }
  const start = previous ? (order.indexOf(previous.kind) + 1) % order.length : 0;
  available.sort(
    (a, b) =>
      ((order.indexOf(a.kind) - start + order.length) % order.length) -
      ((order.indexOf(b.kind) - start + order.length) % order.length),
  );
  if (!previous && available.at(-1)?.kind === 'anniversary') available.unshift(available.pop()!);
  else if (!previous)
    available.push(
      ...available.splice(
        0,
        Math.min(available.length - 1, Math.max(0, Math.floor(categorySeed * available.length))),
      ),
    );
  let offsetFailed = false;
  let fallback: HomeReminder | null = null;
  for (const { kind, filter, page } of available) {
    const index = Math.min(page.total - 1, Math.max(0, Math.floor(seed * page.total)));
    const at = async (offset: number) =>
      page.records[offset] ?? (await read({ ...filter, offset })).records[0] ?? null;
    try {
      let record = await at(index);
      if (record && previous?.record.id === record.id && previous.kind === kind) {
        if (page.total > 1) record = await at((index + 1) % page.total);
        else if (available.length > 1) continue;
      }
      if (!record || !matches(kind, record, filter)) continue;
      // Prefer another memory on arrival, without extra paging or skipping categories on shuffle.
      if (!previous && recentIds.length) {
        const recent = (entry: MemoryRecord) =>
          recentIds.includes(entry.id) || (!!entry.itemId && recentIds.includes(entry.itemId));
        const personal = (entry: MemoryRecord) =>
          entry.hasPhoto || !!entry.note?.trim() || !!entry.order || !!entry.version;
        if (recent(record) || !personal(record)) {
          const others = page.records.filter((entry) => !recent(entry) && matches(kind, entry, filter));
          const detailed = others.find(personal);
          if (detailed) record = detailed;
          else if (recent(record)) {
            fallback ??= { kind, record, filter, hasAnother, scope };
            if (!others.length) continue;
            record = others[0];
          }
        }
      }
      return { kind, record, filter, hasAnother, scope };
    } catch {
      offsetFailed = true;
    }
  }
  if (fallback) return fallback;
  if (offsetFailed) throw new Error('Reminders couldn’t load. Try again.');
  return null;
}
