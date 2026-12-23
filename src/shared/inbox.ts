import { z } from 'zod';
import { itemInput, logInput } from './validation';

import { visitContext } from './visit-context';

export const inboxVisitInput = z
  .object({
    expectedRevision: z.number().int().nonnegative(),
    happenedOn: logInput.shape.happenedOn,
    note: z.string().trim().max(4000),
    context: visitContext,
    useAsOverall: z.boolean(),
    photo: z.string().min(1).max(1_200_000).optional(),
  })
  .strict()
  .refine((v) => !v.useAsOverall || !!v.context.reaction, 'Choose a reaction first.');

export type InboxVisitInput = z.infer<typeof inboxVisitInput>;
const inboxVisitEdit = z
  .object({
    expectedRevision: z.number().int().nonnegative(),
    happenedOn: logInput.shape.happenedOn,
    note: z.string().trim().max(4000),
    reaction: itemInput.shape.decision,
    photo: z.string().min(1).max(1_200_000).nullable().optional(),
  })
  .strict();
export const inboxVisitChange = z.union([
  inboxVisitEdit,
  z.object({ trash: z.literal(true), expectedRevision: inboxVisitEdit.shape.expectedRevision }).strict(),
]);
export type InboxVisitChange = z.infer<typeof inboxVisitChange>;
export const mergeTarget = z
  .object({ id: z.string().uuid(), updatedAt: z.number().int().nonnegative() })
  .strict();
export type MergeTarget = z.infer<typeof mergeTarget>;
export const inboxLimit = 500;
const time = z.number().int().nonnegative().max(8640000000000000);
export const inboxPayload = itemInput.safeExtend({
  memory: z
    .object({
      happenedOn: logInput.shape.happenedOn,
      reaction: itemInput.shape.decision,
    })
    .strict()
    .nullable()
    .optional(),
});
const inboxPhoto = z
  .object({
    id: z.string().uuid(),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    fingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
    createdAt: time,
    available: z.boolean(),
  })
  .strict();
const inboxVisit = z
  .object({
    id: z.string().uuid(),
    createdAt: time,
    happenedOn: logInput.shape.happenedOn,
    note: z.string().max(4000),
    context: visitContext,
    photo: inboxPhoto.nullable(),
  })
  .strict();
export type InboxVisit = z.infer<typeof inboxVisit>;
export const inboxEntry = inboxPayload.and(
  z.object({
    id: z.string().uuid(),
    revision: z.number().int().nonnegative(),
    createdAt: time,
    updatedAt: time,
    photo: inboxPhoto.nullable().optional(),
    visits: z.array(inboxVisit).optional(),
  }),
);
export type InboxEntry = z.infer<typeof inboxEntry>;
// Original memories share the find's note, photo and editor. Only repeat
// visits have an independent record, even when an entry is backdated.
export function inboxHistory(entry: InboxEntry) {
  const rows: (InboxVisit & { original?: true })[] = [...(entry.visits ?? [])];
  if (entry.memory) {
    rows.push({
      original: true,
      id: entry.id,
      createdAt: entry.createdAt,
      happenedOn: entry.memory.happenedOn,
      note: entry.note,
      photo: entry.photo ?? null,
      context: {
        location: entry.context?.location ?? '',
        version: entry.context?.version ?? '',
        order: '',
        reaction: entry.memory.reaction,
      },
    });
  }
  return rows.sort(
    (a, b) =>
      b.happenedOn.localeCompare(a.happenedOn) || b.createdAt - a.createdAt || b.id.localeCompare(a.id),
  );
}

export function inboxVisitCount(entry: Pick<InboxEntry, 'memory' | 'visits'>) {
  return (entry.visits?.length ?? 0) + Number(!!entry.memory);
}

export const inboxCreate = z.object({ item: inboxPayload }).strict();
export const inboxEdit = inboxCreate.extend({ expectedRevision: z.number().int().nonnegative() }).strict();
export const inboxFile = z
  .object({
    targetListId: z.string().uuid(),
    merge: mergeTarget.optional(),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();
export type InboxPayload = z.infer<typeof inboxPayload>;
