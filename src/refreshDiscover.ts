import type { QueryClient } from '@tanstack/react-query';
import type { InboxEntry } from './shared/inbox';
import type { MemoryPage, MemoryRecord } from './shared/memories';
import type { Item } from './shared/models';

// Comparisons can span multiple filters. Picks are a fixed draw, so refetching
// the list to update one card would replace the other choices at random.
export function refreshDiscover(client: QueryClient, saved: Item | InboxEntry) {
  function update(record: MemoryRecord) {
    const matches =
      'listId' in saved
        ? record.kind === 'saved' &&
          record.listId === saved.listId &&
          (record.itemId ?? record.id) === saved.id
        : record.kind === 'unfiled' && record.id === saved.id;
    if (!matches) return record;
    return {
      ...record,
      title: saved.title,
      type: saved.type,
      note: saved.note,
      location: saved.context?.location ?? '',
      version: saved.context?.version ?? '',
      reaction: saved.decision,
      wantToTry: !!saved.wantToTry,
      hasPhoto: 'listId' in saved ? saved.hasPhoto : !!saved.photo?.available,
    };
  }

  client.setQueriesData<{ selection: MemoryRecord[] }>(
    { queryKey: ['discover-return'] },
    (state) => state && { ...state, selection: state.selection.map(update) },
  );
  for (const { queryKey } of client.getQueryCache().findAll({ queryKey: ['patterns', 'choice-picks'] })) {
    const view = queryKey[2];
    client.setQueryData<MemoryPage>(queryKey, (page) => {
      if (!page) return;
      const records = page.records.flatMap((record) => {
        const next = update(record);
        if (next === record) return [record];
        // Keep eligibility in sync with the saved-choice filter in routes/memories.
        if (next.reaction && next.reaction !== 'favorite') return [];
        if (next.wantToTry) return view === 'favorite' ? [] : [next];
        return view !== 'want' && next.reaction === 'favorite' ? [next] : [];
      });
      return { ...page, records, total: page.total - (page.records.length - records.length) };
    });
  }
}
