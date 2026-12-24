import { retireCreationUndo } from '../shared/feedback';
import { refreshDiscover } from '../refreshDiscover';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { today } from '../format';
import { preparePhoto } from '../shared/photos';
import { emptyVisitContext } from '../shared/visit-context';
import { api } from '../api';
import { inboxPayload, type InboxEntry } from '../shared/inbox';
import type { Item, ItemDecision, Log } from '../shared/models';

export type PlanDraft = {
  key: string;
  visit: boolean;
  decision: ItemDecision | null;
  reaction: ItemDecision | null;
  useAsOverall: boolean;
  happenedOn: string;
  note: string;
  photo: File | null;
  detail?: { field: 'version' | 'location' | 'order'; value: string };
  repeat?: boolean;
};

export function newPlanDraft(): PlanDraft {
  return {
    key: crypto.randomUUID(),
    visit: false,
    decision: null,
    reaction: null,
    useAsOverall: false,
    happenedOn: today(),
    note: '',
    photo: null,
  };
}

export async function encodePhoto(file: File) {
  const photo = await preparePhoto(file);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read this photo. Try another one.'));
    reader.readAsDataURL(photo);
  });
}

type TryTarget = { kind: 'item'; item: Item } | { kind: 'inbox'; entry: InboxEntry };

export function useSaveTried() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ draft, ...target }: TryTarget & { draft: PlanDraft }) => {
      const { decision } = draft;
      if (draft.visit) {
        const context = { ...emptyVisitContext, reaction: draft.reaction };
        if (draft.detail) context[draft.detail.field] = draft.detail.value;
        const photo = draft.photo ? await encodePhoto(draft.photo) : undefined;
        if (target.kind === 'inbox') {
          const { entry } = await api.createInboxVisit(
            target.entry.id,
            {
              expectedRevision: target.entry.revision,
              happenedOn: draft.happenedOn,
              note: draft.note,
              context,
              useAsOverall: draft.useAsOverall,
              photo,
            },
            draft.key,
          );
          // The reply includes the full history, newest date first. A backdated
          // visit can be anywhere in it. Avoid guessing after an ambiguous retry.
          const known = new Set(target.entry.visits?.map((visit) => visit.id));
          const added = entry.visits?.filter((visit) => !known.has(visit.id));
          return { kind: 'inbox' as const, entry, visitId: added?.length === 1 ? added[0].id : undefined };
        }
        const { item, log } = await api.createExperience(
          target.item.listId,
          {
            itemId: target.item.id,
            title: target.item.title,
            type: target.item.type,
            happenedOn: draft.happenedOn,
            note: draft.note,
            context,
            plan: {
              expectedUpdatedAt: target.item.updatedAt,
              useAsOverall: draft.useAsOverall,
              photo,
              ...(draft.repeat ? { repeat: true } : {}),
            },
          },
          draft.key,
        );
        return { kind: 'item' as const, item, log, visitId: log?.id };
      }
      if (target.kind === 'item') {
        const { item } = await api.updateItem(target.item.id, {
          ...(decision ? { decision } : {}),
          wantToTry: false,
          tried: true,
        });
        return { kind: 'item' as const, item };
      }
      const { entry } = await api.updateInbox(
        target.entry.id,
        {
          ...inboxPayload.parse(target.entry),
          decision: decision ?? target.entry.decision,
          wantToTry: false,
          tried: true,
        },
        target.entry.revision,
      );
      return { kind: 'inbox' as const, entry };
    },
    onSuccess: (result) => {
      const saved = result.kind === 'item' ? result.item : result.entry;
      refreshDiscover(client, saved);
      retireCreationUndo(saved.id);
      if (result.kind === 'item') {
        const { item, log } = result;
        if (log)
          client.setQueryData<{ logs: Log[] }>(
            ['logs', item.listId],
            (current) =>
              current && {
                logs: [log, ...current.logs.filter((existing) => existing.id !== log.id)],
              },
          );
        client.setQueryData(['item', item.id], { item });
        client.setQueryData<{ items: Item[] }>(
          ['items', item.listId],
          (current) =>
            current && {
              items: current.items.map((existing) => (existing.id === item.id ? item : existing)),
            },
        );
      } else {
        const { entry } = result;
        client.setQueryData(['inbox', 'record', entry.id], { entry });
        client.setQueryData<{ entries: InboxEntry[] }>(
          ['inbox'],
          (current) =>
            current && {
              entries: current.entries.map((existing) => (existing.id === entry.id ? entry : existing)),
            },
        );
      }
      for (const key of [
        'items',
        'item',
        'inbox',
        'try-review',
        'list',
        'lists',
        'overview',
        'patterns',
        'logs',
      ])
        void client.invalidateQueries({ queryKey: [key] });
    },
  });
}
