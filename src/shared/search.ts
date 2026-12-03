import { z } from 'zod';
import type { SearchResult } from './models';

export const searchPageSize = 40;
const searchScope = z.enum(['all', 'lists', 'items', 'logs', 'exercises', 'inbox']);
export type SearchScope = z.infer<typeof searchScope>;
const searchStatus = z.enum(['all', 'tried', 'want']);
const searchCall = z.enum(['', 'favorite', 'meh', 'would_not_again', 'none']);
const searchCollection = z.union([z.literal(''), z.literal('inbox'), z.string().uuid()]);
export const searchFilter = z.object({
  scope: searchScope.default('all'),
  list: searchCollection.default(''),
  status: searchStatus.default('all'),
  call: searchCall.default(''),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
export type SearchFilter = z.infer<typeof searchFilter>;
export interface SearchPage {
  results: SearchResult[];
  nextOffset: number | null;
}
