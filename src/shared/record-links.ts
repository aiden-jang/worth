export function recordHref(listId: string | null, kind: 'item' | 'log' | 'inbox', id: string) {
  return kind === 'inbox' ? `/inbox?focus=${id}&view=1` : `/lists/${listId}?focus=${kind}:${id}&view=1`;
}

export type SavedRecordTarget =
  | { kind: 'inbox'; id: string; listId: null; visitId?: string }
  | { kind: 'item' | 'log'; id: string; listId: string };

export function homeRecordHref(listId: string | null, kind: SavedRecordTarget['kind'], id: string) {
  const params = new URLSearchParams({ record: id, kind });
  if (listId) params.set('list', listId);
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
