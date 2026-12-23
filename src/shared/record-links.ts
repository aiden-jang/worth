export function recordHref(listId: string | null, kind: 'item' | 'log' | 'inbox', id: string) {
  return kind === 'inbox' ? `/inbox?focus=${id}&view=1` : `/lists/${listId}?focus=${kind}:${id}&view=1`;
}

export function inboxVisitHref(entryId: string, visitId: string) {
  return recordHref(null, 'inbox', entryId) + '&visit=' + visitId;
}

export function journalRecordHref(record: {
  kind: 'item' | 'revisit' | 'inbox' | 'visit' | 'activity';
  id: string;
  listId: string | null;
  inboxId?: string;
}) {
  const { kind, id, listId, inboxId } = record;
  if (inboxId) return inboxVisitHref(inboxId, id);
  if (kind === 'inbox') return recordHref(null, 'inbox', id);
  return recordHref(listId, kind === 'item' || kind === 'revisit' ? 'item' : 'log', id);
}

export type SavedRecordTarget =
  | { kind: 'inbox'; id: string; listId: null; visitId?: string }
  | { kind: 'item' | 'log'; id: string; listId: string };

export function homeRecordHref(
  listId: string | null,
  kind: SavedRecordTarget['kind'],
  id: string,
  visitId?: string,
) {
  const params = new URLSearchParams({ record: id, kind });
  if (listId) params.set('list', listId);
  if (kind === 'inbox' && visitId) params.set('visit', visitId);
  return `/?${params}`;
}

export function readHomeRecord(params: URLSearchParams): SavedRecordTarget | null {
  const id = params.get('record');
  const kind = params.get('kind');
  const listId = params.get('list');
  const validId = /^[\w-]{1,120}$/;
  if (!id || !validId.test(id)) return null;
  const visit = params.get('visit');
  if (kind === 'inbox')
    return { kind, id, listId: null, ...(visit && validId.test(visit) ? { visitId: visit } : {}) };
  if ((kind === 'item' || kind === 'log') && listId && validId.test(listId)) return { kind, id, listId };
  return null;
}
