import { CaretLeft } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { api, RequestError } from '../api';
import { useConnection } from '../hooks/useConnection';
import { useModalDialog } from '../hooks/useModalDialog';
import { newPlanDraft, useSaveTried } from '../hooks/useSaveTried';
import type { InboxEntry } from '../shared/inbox';
import { itemIdentity } from '../shared/item-details';
import type { Item } from '../shared/models';
import { DialogSaveFooter } from './DialogSaveFooter';
import { PlanReviewFields, planSaveLabel } from './PlanReviewFields';

export function PlanReviewDialog({
  target,
  listName,
  backLabel = 'Back to Want to try',
  onClose,
  onSaved,
}: {
  target: { kind: 'item' | 'inbox'; id: string };
  listName: string;
  backLabel?: string;
  onClose: () => void;
  onSaved: (record: Item | InboxEntry, visit: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const online = useConnection();
  const [draft, setDraft] = useState(newPlanDraft);
  const source = useQuery({
    queryKey: ['try-review', 'plan', target.kind, target.id],
    queryFn: async () =>
      target.kind === 'item'
        ? { kind: 'item' as const, record: (await api.item(target.id)).item }
        : { kind: 'inbox' as const, record: (await api.inboxEntry(target.id)).entry },
    refetchOnMount: 'always',
    retry: false,
  });
  const save = useSaveTried();
  const record = source.data?.record;
  const canSave = online && record?.wantToTry && !source.isFetching && !source.isError && !save.isPending;
  useModalDialog(dialog);

  function close() {
    if (!save.isPending) onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave || !source.data) return;
    const update =
      source.data.kind === 'item'
        ? { kind: 'item' as const, item: source.data.record }
        : { kind: 'inbox' as const, entry: source.data.record };
    save.mutate(
      { ...update, draft },
      {
        onSuccess: (result) => onSaved(result.kind === 'item' ? result.item : result.entry, draft.visit),
        onError: (error) => {
          if (error instanceof RequestError && error.status === 409) void source.refetch();
        },
      },
    );
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="editor-dialog plan-review-dialog record-tried"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
    >
      <div className="editor-inner">
        <header className="editor-head quick-plan-review-head">
          <button
            type="button"
            className="icon-button"
            aria-label={backLabel}
            autoFocus
            disabled={save.isPending}
            onClick={close}
          >
            <CaretLeft size={22} aria-hidden="true" />
          </button>
          <h2 id={heading}>How was it?</h2>
        </header>
        {source.isError ? (
          <p role="alert" className="form-error">
            Saved details couldn’t load.{' '}
            <button type="button" onClick={() => void source.refetch()}>
              Try again
            </button>
          </p>
        ) : !online && !record ? (
          <p role="status">Connect to review this plan.</p>
        ) : !record ? (
          <p role="status">Opening saved details…</p>
        ) : !record.wantToTry ? (
          <p role="status">This item has already left Want to try.</p>
        ) : (
          <form className="editor-form quick-entry-form" onSubmit={submit}>
            <PlanReviewFields
              record={record}
              context={[
                listName,
                record.type,
                source.data?.kind === 'item' && itemIdentity(source.data.record),
              ]
                .filter(Boolean)
                .join(' · ')}
              draft={draft}
              disabled={!canSave}
              onChange={(value) => {
                save.reset();
                setDraft(value);
              }}
            />
            {save.isError && (
              <p role="alert" className="form-error">
                {save.error.message}
              </p>
            )}
            {!online && <p role="status">Connect to save your review.</p>}
            <DialogSaveFooter>
              <button type="submit" className="button button-accent" disabled={!canSave}>
                {planSaveLabel(draft, save)}
              </button>
            </DialogSaveFooter>
          </form>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
