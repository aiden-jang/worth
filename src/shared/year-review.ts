export interface ReviewCounts {
  saved: number;
  favorites: number;
  visits: number;
}
export interface YearReview extends ReviewCounts {
  year: string;
  years: string[];
  months: (ReviewCounts & { month: string })[];
  finds: { id: string; listId: string | null; title: string }[];
  mostVisited: { id: string; listId: string; title: string; visits: number } | null;
}
