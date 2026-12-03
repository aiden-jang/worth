import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { decisionLabel } from '../shared/decisions';
import { showMessage } from '../shared/feedback';
import type { Item, ItemDecision } from '../shared/models';

export function useSaveItemOpinion() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ item, decision }: { item: Item; decision: ItemDecision | null }) =>
      api.updateItem(item.id, { decision }),
    onSuccess: ({ item }) => {
      client.setQueryData<{ items: Item[] }>(
        ['items', item.listId],
        (current) =>
          current && {
            items: current.items.map((value) => (value.id === item.id ? item : value)),
          },
      );
      client.setQueryData(['item', item.id], { item });
      showMessage(
        item.decision
          ? `${decisionLabel(item.decision)} saved for ${item.title}.`
          : `Call cleared for ${item.title}.`,
      );
      for (const key of ['items', 'item', 'list', 'lists', 'overview', 'patterns', 'search'])
        void client.invalidateQueries({ queryKey: [key] });
    },
  });
}
