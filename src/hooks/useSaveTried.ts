import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { inboxPayload, type InboxEntry } from '../shared/inbox';
import type { Item, ItemDecision } from '../shared/models';

type TryTarget = { kind: 'item'; id: string } | { kind: 'inbox'; entry: InboxEntry };

export function useSaveTried() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ decision, ...target }: TryTarget & { decision?: ItemDecision }) => {
      if (target.kind === 'item') {
        const { item } = await api.updateItem(target.id, {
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
      if (result.kind === 'item') {
        const { item } = result;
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
        'search',
      ])
        void client.invalidateQueries({ queryKey: [key] });
    },
  });
}
