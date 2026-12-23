import { z } from 'zod';
export const visitContext = z
  .object({
    location: z.string().trim().max(120).default(''),
    version: z.string().trim().max(120).default(''),
    order: z.string().trim().max(500).default(''),
    reaction: z.enum(['favorite', 'meh', 'would_not_again']).nullable().default(null),
  })
  .strict();
export type VisitContext = z.infer<typeof visitContext>;
// Only use details saved on this entry. An edit to the parent must not
// change what someone ordered, watched or read on an earlier date.
export function entryDetails(context?: {
  order?: string | null;
  version?: string | null;
  location?: string | null;
}) {
  if (!context) return '';
  const values = [context.order, context.version, context.location].map((v) => v?.trim()).filter(Boolean);
  return [...new Set(values)].join(' · ');
}

export const emptyVisitContext: VisitContext = visitContext.parse({});
export const hasVisitContext = (value: VisitContext | undefined) =>
  !!value && Boolean(value.location || value.version || value.order || value.reaction);
export const visitReactionLabel = (value: VisitContext['reaction']) =>
  value === 'favorite'
    ? 'Favorite this time'
    : value === 'meh'
      ? 'Meh this time'
      : value === 'would_not_again'
        ? 'Not again this time'
        : 'No reaction';
