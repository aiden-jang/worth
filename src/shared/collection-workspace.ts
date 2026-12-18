import type { Item } from './models';
import type { SavedViewFilters } from './workspace';

export const notOpenedLatelyDays = 120;

export function wasOpenedLongAgo(item: Item, now = Date.now()): boolean {
  if (!item.lastLoggedOn) return true;
  const lastOpened = new Date(`${item.lastLoggedOn}T12:00:00Z`).getTime();
  if (Number.isNaN(lastOpened)) return true;
  return lastOpened < now - notOpenedLatelyDays * 24 * 60 * 60 * 1000;
}

export function matchesBrowseMode(item: Item, view: SavedViewFilters['browse']): boolean {
  if (view === 'want') return Boolean(item.wantToTry);
  if (view === 'tried') return Boolean(item.tried || item.decision || item.logCount);
  if (view === 'queue') return Boolean(item.revisitQueued);
  if (view === 'kept') return item.decision === 'favorite';
  if (view === 'revisited') return item.logCount > 1;
  if (view === 'not-opened-lately') return wasOpenedLongAgo(item);
  return true;
}

export function collectionBrowseCount(mode: SavedViewFilters['browse'], items: Item[]): number {
  return items.filter((item) => matchesBrowseMode(item, mode)).length;
}
