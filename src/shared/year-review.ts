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
  months: (ReviewCounts & { month: string })[];
  finds: YearFind[];
  mostVisited: (YearFind & { listId: string; visits: number }) | null;
}
