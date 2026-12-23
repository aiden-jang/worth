import type { MemoryRecord } from './memories';

export type MonthlyHighlight = Pick<
  MemoryRecord,
  'kind' | 'id' | 'itemId' | 'listId' | 'title' | 'date' | 'note' | 'hasPhoto'
>;

export interface ReviewCounts {
  saved: number;
  favorites: number;
  visits: number;
}
interface YearFind {
  id: string;
  listId: string | null;
  title: string;
  photo?: string | null;
}
export interface YearReview extends ReviewCounts {
  year: string;
  years: string[];
  months: (ReviewCounts & { month: string; highlight?: MonthlyHighlight })[];
  finds: YearFind[];
  mostVisited: (YearFind & { listId: string; visits: number }) | null;
}
