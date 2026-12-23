import { z } from 'zod';
import { homeRecordHref, inboxVisitHref, recordHref } from './record-links';
import { logInput } from './validation';
import { visitContext } from './visit-context';
import type { ItemDecision } from './models';
import { itemContext } from './item-context';

export const experienceInput = z
  .object({
    itemId: z.string().uuid().nullable(),
    title: z.string().trim().min(1).max(120),
    type: z.string().trim().max(60).default(''),
    happenedOn: logInput.shape.happenedOn,
    note: z.string().trim().max(4000).default(''),
    context: visitContext.prefault({}),
    itemContext: itemContext.optional(),
    plan: z
      .object({
        expectedUpdatedAt: z.number().int().nonnegative(),
        repeat: z.boolean().optional(),
        useAsOverall: z.boolean(),
        photo: z.string().min(1).max(1_200_000).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (value) => !value.plan || (value.itemId && (!value.plan.useAsOverall || value.context.reaction)),
    'Choose a saved plan and a reaction before changing its overall call.',
  )
  .refine(
    (value) => !value.itemId || !value.itemContext,
    'Edit the saved item to change its product details.',
  );
export type ExperienceInput = z.infer<typeof experienceInput>;

export const memoryFilter = z
  .object({
    location: z.string().trim().max(120).default(''),
    suggest: z.literal('1').optional(),
    rediscover: z.enum(['favorites', 'plans']).optional(),
    mode: z.enum(['visits', 'saved']).default('visits'),
    call: z.enum(['', 'favorite', 'meh', 'would_not_again']).default(''),
    want: z.enum(['', '0', '1']).default(''),
    id: z.string().max(100).default(''),
    experiences: z.enum(['', '1']).default(''),
    list: z.union([z.literal(''), z.literal('inbox'), z.string().uuid()]).default(''),
    from: z.union([z.literal(''), logInput.shape.happenedOn]).default(''),
    to: z.union([z.literal(''), logInput.shape.happenedOn]).default(''),
    q: z.string().trim().max(120).default(''),
    type: z.string().max(60).default(''),
    label: z.string().max(32).default(''),
    brand: z.string().trim().max(240).default(''),
    archived: z.enum(['0', '1']).default('0'),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
    pick: z.enum(['', 'all', 'again', 'try']).default(''),
    exclude: z
      .string()
      .max(110)
      .refine(
        (value) => !value || z.array(z.string().uuid()).max(3).safeParse(value.split(',')).success,
        'Choose up to three saved records.',
      )
      .default(''),
  })
  .refine(
    (value) => !value.rediscover || (value.mode === 'saved' && value.archived === '0'),
    'Rediscover current saved records.',
  )
  .refine((value) => !value.from || !value.to || value.from <= value.to, 'End date must follow start date.')
  .refine(
    (value) => !value.pick || (value.mode === 'saved' && value.archived === '0' && value.offset === 0),
    'Picks use current saved records.',
  )
  .refine((value) => !value.exclude || !!value.pick, 'Only picks can set aside earlier choices.');
export type MemoryFilter = z.infer<typeof memoryFilter>;
export interface MemoryRecord {
  id: string;
  itemId: string | null;
  listId: string | null;
  listName: string;
  title: string;
  note: string;
  date: string;
  kind: 'visit' | 'activity' | 'saved' | 'unfiled' | 'unfiled-visit';
  location: string;
  order: string;
  version?: string;
  reaction: ItemDecision | null;
  hasPhoto: boolean;
  wantToTry?: boolean;
  type?: string;
  evidence?: {
    title: string;
    id: string;
    listId: string | null;
    itemId: string;
    date: string;
    note: string;
    reaction: ItemDecision | null;
    shared?: string;
  };
}
export type MemoryTarget = Pick<MemoryRecord, 'kind' | 'id' | 'listId' | 'itemId'>;
export interface MemoryPage {
  suggestion?: MemoryTarget & Pick<MemoryRecord, 'date' | 'title'>;
  records: MemoryRecord[];
  total: number;
  nextOffset: number | null;
}
export interface PreferenceGroup {
  listId: string;
  listName: string;
  kind: 'collection' | 'type' | 'label' | 'brand';
  basis: 'records' | 'visits';
  name: string;
  favorite: number;
  meh: number;
  notAgain: number;
  unrated: number;
}
export interface VisitChange {
  itemId: string;
  listId: string | null;
  title: string;
  visits: number;
  hasPhoto: boolean;
  history: { id?: string; note?: string; hasPhoto?: number; date: string; reaction: ItemDecision }[];
  split: number;
}
export interface Preferences {
  change?: VisitChange;
  groups: PreferenceGroup[];
  rediscover: { itemId: string; listId: string | null; title: string; lastDate: string }[];
  returns: {
    itemId: string;
    listId: string | null;
    title: string;
    visits: number;
    favorites: number;
    lastDate: string;
  }[];
}

export function isSavedMemory(record: MemoryTarget) {
  return record.kind === 'saved' || record.kind === 'unfiled';
}
export function memorySourceHref(record: MemoryTarget, from: 'source' | 'home' = 'source') {
  const href = from === 'home' ? homeRecordHref : recordHref;
  if (record.kind === 'unfiled-visit') {
    const findId = record.itemId ?? record.id;
    return from === 'home'
      ? homeRecordHref(null, 'inbox', findId, record.id)
      : inboxVisitHref(findId, record.id);
  }
  if (record.kind === 'unfiled') return href(null, 'inbox', record.id);
  return href(
    record.listId,
    record.kind === 'saved' ? 'item' : 'log',
    record.kind === 'saved' ? (record.itemId ?? record.id) : record.id,
  );
}
export function memoryPhotoHref(record: MemoryTarget) {
  if (record.kind === 'unfiled-visit' && record.itemId) return '/api/inbox-visits/' + record.id + '/photo';
  const kind =
    record.kind === 'unfiled' || record.kind === 'unfiled-visit'
      ? 'inbox'
      : isSavedMemory(record)
        ? 'items'
        : 'logs';
  return `/api/${kind}/${record.id}/photo`;
}
