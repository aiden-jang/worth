import { X } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { api, RequestError } from '../api';
import { useModalDialog } from '../hooks/useModalDialog';
import { recordHref, type SavedRecordTarget } from '../shared/record-links';
import { RecordDetails, type SavedRecordDetails } from './RecordDetails';

type ReaderControls = {
  onClose: () => void;
  restoreFocus: () => HTMLElement | null | undefined;
};

export function SavedRecordReader({
  target,
  onClose,
  onOpenLog,
  restoreFocus,
}: ReaderControls & { target: SavedRecordTarget; onOpenLog: (id: string) => void }) {
  const navigate = useNavigate();
  const listId = target.listId ?? '';
  const inbox = useQuery({
    queryKey: ['inbox', 'record', target.id],
    queryFn: () => api.inboxEntry(target.id),
    enabled: target.kind === 'inbox',
    retry: false,
  });
  const list = useQuery({
    queryKey: ['list', listId],
    queryFn: () => api.list(listId),
    enabled: Boolean(listId),
    retry: false,
  });
  const collection = list.data?.list.kind === 'collection';
  const items = useQuery({
    queryKey: ['items', listId],
    queryFn: () => api.items(listId),
    enabled: collection,
    retry: false,
  });
  const logs = useQuery({
    queryKey: ['logs', listId],
    queryFn: () => api.logs(listId),
    enabled: Boolean(listId),
    retry: false,
  });
  const queries = target.kind === 'inbox' ? [inbox] : collection ? [list, items, logs] : [list, logs];
  const loading = queries.some((query) => query.isPending);
  const errors = queries.filter((query) => query.isError);
  const entries = logs.data?.logs ?? [];
  const log = target.kind === 'log' ? entries.find((entry) => entry.id === target.id) : undefined;
  const itemId = target.kind === 'item' ? target.id : log?.itemId;
  const item = items.data?.items.find(
    (entry) => entry.id === itemId || (!!itemId && entry.mergedIds?.includes(itemId)),
  );
  const listName = target.kind === 'inbox' ? 'Unfiled' : list.data?.list.name;
  let record: SavedRecordDetails | undefined;
  if (target.kind === 'inbox' && inbox.data) record = { kind: 'inbox', entry: inbox.data.entry };
  if (target.kind === 'item' && item && list.data)
    record = {
      kind: 'item',
      item,
      logs: entries,
      rank: list.data.list.rankedIds.indexOf(item.id) + 1 || undefined,
    };
  if (log) record = { kind: 'log', log, item };

  if (loading || errors.length || !record || !listName) {
    const retry = errors.some(({ error }) => !(error instanceof RequestError && error.status === 404));
    return (
      <ReaderStatus
        loading={loading && !errors.length}
        onClose={onClose}
        restoreFocus={restoreFocus}
        onRetry={retry ? () => errors.forEach((query) => void query.refetch()) : undefined}
      />
    );
  }

  const href = recordHref(target.listId, target.kind, record.kind === 'item' ? record.item.id : target.id);
  const editHref = href.replace('&view=1', record.kind === 'log' && collection ? '&view=edit' : '');
  return (
    <RecordDetails
      record={record}
      listName={listName}
      compactNoCall
      restoreFocus={restoreFocus}
      onClose={onClose}
      onEdit={() =>
        record.kind === 'item'
          ? navigate(editHref + '&view=edit', { state: { returnToSavedReader: true } })
          : navigate(editHref)
      }
      onRevisit={record.kind === 'item' ? () => navigate(editHref + '&log=1') : undefined}
      onOpenLog={collection ? onOpenLog : undefined}
    />
  );
}

function ReaderStatus({
  loading,
  onRetry,
  onClose,
  restoreFocus,
}: ReaderControls & { loading: boolean; onRetry?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useModalDialog(dialog, restoreFocus);
  return createPortal(
    <dialog
      className="editor-dialog record-reader"
      aria-labelledby={title}
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="editor-inner">
        <header className="editor-head">
          <h2 id={title}>{loading ? 'Opening saved record…' : 'Couldn’t open this record.'}</h2>
          <button className="icon-button" aria-label="Close details" onClick={onClose}>
            <X size={22} />
          </button>
        </header>
        {onRetry && (
          <button className="button button-outline" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
