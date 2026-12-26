import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { decisionLabel } from '../shared/decisions';
import { inboxPayload, type InboxEntry } from '../shared/inbox';
import { refreshDiscover } from '../refreshDiscover';
import { retireCreationUndo, showMessage } from '../shared/feedback';
import type { Item, ItemDecision } from '../shared/models';

export function useSaveItemOpinion() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ item, decision }: { item: Item | InboxEntry; decision: ItemDecision | null }) =>
      'listId' in item
        ? api.updateItem(item.id, { decision })
        : api.updateInbox(item.id, inboxPayload.parse({ ...item, decision }), item.revision),
    onSuccess: (result) => {
      const item = 'entry' in result ? result.entry : result.item;
      if ('listId' in item) {
        client.setQueryData<{ items: Item[] }>(
          ['items', item.listId],
          (current) =>
            current && {
              items: current.items.map((value) => (value.id === item.id ? item : value)),
            },
        );
        client.setQueryData(['item', item.id], { item });
      } else {
        client.setQueryData(['inbox', 'record', item.id], { entry: item });
        client.setQueryData<{ entries: InboxEntry[] }>(
          ['inbox'],
          (current) =>
            current && { entries: current.entries.map((entry) => (entry.id === item.id ? item : entry)) },
        );
        void client.invalidateQueries({ queryKey: ['inbox'] });
      }
      refreshDiscover(client, item);
      retireCreationUndo(item.id);
      showMessage(
        item.decision
          ? `${decisionLabel(item.decision)} saved for ${item.title}.`
          : `Call cleared for ${item.title}.`,
      );
      for (const key of ['items', 'item', 'list', 'lists', 'overview', 'patterns'])
        void client.invalidateQueries({ queryKey: [key] });
    },
  });
}
