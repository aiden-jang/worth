import { retireCreationUndo } from '../shared/feedback';
import { refreshDiscover } from '../refreshDiscover';
import { DialogSaveFooter } from './DialogSaveFooter';
import { useModalDialog } from '../hooks/useModalDialog';
import { BookmarkSimple, CaretDown, LockSimple, PencilSimple, Plus, Trash, X } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { api, type ItemInput } from '../api';
import { formatDate, today } from '../format';
import { useConnection } from '../hooks/useConnection';
import { useDraft } from '../hooks/useDraft';
import { useDraftPhoto } from '../hooks/useDraftPhoto';
import { isItemDraft, isRevisitDraft } from '../shared/drafts';
import type { Item, Log } from '../shared/models';
import { preparePhoto } from '../shared/photos';
import { CollectionLogEditor } from './CollectionLogEditor';
import { ConfirmDialog } from './ConfirmDialog';
import { DraftPhoto } from './DraftPhoto';
import { MergedRecords } from './MergedRecords';
import { CallChoices } from './PersonalCall';
import { PhotoControl } from './PhotoControl';
import { ItemContextEditor } from './ItemContextEditor';
import { VisitContextReadout } from './VisitContext';
import { emptyItemContext } from '../shared/item-context';
import {
  collectionDetailProfile,
  detailField,
  hasItemDetails,
  hasProductDetails,
  itemBrand,
  pricePaid,
} from '../shared/item-details';
import { ItemDetailsFields, ItemTypeField } from './ItemDetailsFields';
import '../item-editor.css';
import '../capture-controls.css';

const emptyItem: ItemInput = {
  context: emptyItemContext,
  expectedContextRevision: 0,
  wantToTry: false,
  title: '',
  type: '',
  note: '',
  decision: null,
  startedOn: null,
  endedOn: null,
};

export function ItemEditor({
  listId,
  collectionName = '',
  item,
  items,
  logs,
  focusLogId,
  focusLogComposer,
  focusNoteComposer,
  onClose,
  onCreated,
  onRemoved,
  onSaved,
  initialTitle,
  draftName,
  onNameChange,
}: {
  listId: string;
  collectionName?: string;
  item: Item | null;
  items: Item[];
  logs: Log[];
  focusLogId: string | null;
  focusLogComposer: boolean;
  focusNoteComposer: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
  onSaved?: (compact: boolean) => void;
  onRemoved?: () => void;
  initialTitle?: string;
  draftName?: string;
  onNameChange?: (title: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const formId = useId();
  const logNoteInput = useRef<HTMLInputElement>(null);
  const itemNoteInput = useRef<HTMLTextAreaElement>(null);
  const client = useQueryClient();
  const [phone, setPhone] = useState(
    () => window.matchMedia?.('(max-width: 680px)').matches ?? window.innerWidth <= 680,
  );
  const compact = phone && Boolean(item) && !focusLogComposer && !focusLogId;
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 680px)');
    const update = () => setPhone(media?.matches ?? window.innerWidth <= 680);
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  const draft = useDraft<ItemInput>(
    draftName ?? `item:${listId}:${item?.id ?? 'new'}`,
    item ? fromItem(item) : { ...emptyItem, title: initialTitle ?? '' },
    isItemDraft,
  );
  const { form, setForm } = draft;
  useEffect(() => {
    if (initialTitle !== undefined && !item) setForm((current) => ({ ...current, title: initialTitle }));
  }, [initialTitle, item, setForm]);
  const photoDraft = useDraftPhoto(draftName ?? `item:${listId}:${item?.id ?? 'new'}`);
  const photo = photoDraft.file;
  const setPhoto = photoDraft.change;
  const online = useConnection();
  const previousItemId = useRef(item?.id);
  const [savedForm, setSavedForm] = useState<ItemInput>(
    item ? fromItem(item) : { ...emptyItem, title: initialTitle ?? '' },
  );
  const [initialLog, setInitialLog] = useState(() => ({ happenedOn: today(), note: '' }));
  const revisit = useDraft(
    draftName ? `${draftName}:revisit` : `revisit:${listId}:${item?.id ?? 'new'}`,
    initialLog,
    isRevisitDraft,
  );
  const { happenedOn: logDate, note: logNote } = revisit.form;
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [confirmingContextReload, setConfirmingContextReload] = useState(false);
  const [editingLog, setEditingLog] = useState<Log | null>(null);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [handledFocusLogId, setHandledFocusLogId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'item'; title: string } | { kind: 'log'; id: string; title: string } | null
  >(null);
  const history = logs.filter(
    (log) => log.itemId === item?.id || item?.mergedIds?.includes(log.itemId ?? ''),
  );
  const hasItemChanges = JSON.stringify(form) !== JSON.stringify(savedForm);
  const hasRevisitChanges = logDate !== initialLog.happenedOn || Boolean(logNote);
  const hasUnsavedChanges = hasItemChanges || hasRevisitChanges || Boolean(photo);

  useModalDialog(dialog, () =>
    [...document.querySelectorAll<HTMLElement>('.collection-index-row')]
      .find((row) => row.dataset.itemId === item?.id)
      ?.querySelector<HTMLElement>(':scope > button'),
  );
  useEffect(() => {
    const nextForm = item ? fromItem(item) : { ...emptyItem, title: initialTitle ?? '' };
    if (previousItemId.current !== item?.id) {
      setForm(nextForm);
      draft.clear();
      previousItemId.current = item?.id;
    }
    setSavedForm(nextForm);
    // Save handles the new baseline. Photo/query refreshes must not replace an active draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);
  useEffect(() => {
    if (!focusLogId || focusLogId === handledFocusLogId || !item) return;
    const focusedLog = logs.find(
      (log) =>
        log.id === focusLogId && (log.itemId === item.id || item.mergedIds?.includes(log.itemId ?? '')),
    );
    if (focusedLog) {
      setEditingLog(focusedLog);
      setHandledFocusLogId(focusLogId);
    }
  }, [focusLogId, handledFocusLogId, item, logs]);
  useEffect(() => {
    if (!focusLogComposer || !item) return;
    requestAnimationFrame(() => {
      logNoteInput.current?.scrollIntoView({ block: 'center' });
      logNoteInput.current?.focus();
    });
  }, [focusLogComposer, item]);
  useEffect(() => {
    if (!focusNoteComposer || !item) return;
    requestAnimationFrame(() => {
      itemNoteInput.current?.scrollIntoView({ block: 'center' });
      itemNoteInput.current?.focus();
    });
  }, [focusNoteComposer, item]);

  const save = useMutation({
    mutationFn: async () => {
      const markedTried = !form.wantToTry && (!item || item.wantToTry);
      const input = cleanItemInput({
        ...form,
        tried: markedTried ? true : undefined,
        decision: form.wantToTry ? (item?.decision ?? null) : form.decision,
      });
      if (item && JSON.stringify(form.context) === JSON.stringify(savedForm.context)) {
        delete input.context;
        delete input.expectedContextRevision;
      }
      const photoKey = photoDraft.operationId.current;
      const blob = photo ? await preparePhoto(photo) : null;
      const id = item?.id ?? draft.savedId.current;
      let result = id
        ? await api.updateItem(id, input)
        : await api.createItem(listId, input, draft.operationId.current);
      draft.rememberSaved(result.item.id);
      if (!id) result = await api.updateItem(result.item.id, input);
      if (blob) {
        const prepared = await photoDraft.freeze(blob, photoKey);
        const uploaded = await api.uploadPhoto('items', result.item.id, prepared.file, prepared.key);
        result.item.hasPhoto = uploaded.hasPhoto;
      }
      return result;
    },
    onSuccess: ({ item: saved }) => {
      draft.clear(fromItem(saved));
      setPhoto(null);
      if (!item) {
        client.setQueryData<{ items: Item[] }>(['items', listId], (current) => ({
          items: [saved, ...(current?.items ?? [])],
        }));
        onCreated(saved.id);
      } else {
        client.setQueryData<{ items: Item[] }>(
          ['items', listId],
          (current) =>
            current && {
              ...current,
              items: current.items.map((entry) => (entry.id === saved.id ? saved : entry)),
            },
        );
        client.setQueryData(['item', saved.id], { item: saved });
        refreshDiscover(client, saved);
        retireCreationUndo(saved.id);
        const nextForm = fromItem(saved);
        setForm(nextForm);
        setSavedForm(nextForm);
      }
      void client.invalidateQueries({ queryKey: ['items', listId] });
      void client.invalidateQueries({ queryKey: ['list', listId] });
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
      if (item) onSaved?.(compact);
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: ['items', listId] });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteItem(item!.id),
    onSuccess: () => {
      revisit.clear(initialLog);
      void client.invalidateQueries({ queryKey: ['items', listId] });
      void client.invalidateQueries({ queryKey: ['logs', listId] });
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['list', listId] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
      if (onRemoved) onRemoved();
      else dialog.current?.close();
    },
  });
  const addLog = useMutation({
    mutationFn: () =>
      api.createLog(listId, {
        itemId: item!.id,
        title: '',
        happenedOn: logDate,
        note: logNote.trim(),
        amount: null,
        unit: '',
        sets: null,
        reps: null,
      }),
    onSuccess: ({ log }) => {
      const next = { happenedOn: log.happenedOn, note: '' };
      revisit.clear(next);
      revisit.setForm(next);
      setInitialLog(next);
      setEditingLog(log);
      void client.invalidateQueries({ queryKey: ['logs', listId] });
      void client.invalidateQueries({ queryKey: ['items', listId] });
      void client.invalidateQueries({ queryKey: ['list', listId] });
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
    },
  });
  const deleteLog = useMutation({
    mutationFn: api.deleteLog,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['logs', listId] });
      void client.invalidateQueries({ queryKey: ['items', listId] });
      void client.invalidateQueries({ queryKey: ['list', listId] });
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
    },
  });

  function saveItem(event: FormEvent) {
    event.preventDefault();
    if (save.isPending || (item && !hasItemChanges)) return;
    save.mutate();
  }
  function logAgain(event: FormEvent) {
    event.preventDefault();
    if (addLog.isPending) return;
    addLog.mutate();
  }

  function requestClose() {
    if (save.isPending || addLog.isPending || remove.isPending) return;
    if (hasUnsavedChanges) {
      setConfirmingDiscard(true);
      return;
    }
    dialog.current?.close();
  }

  const privateNote = (
    <label className="item-editor-private-note">
      <LockSimple size={15} aria-hidden="true" />
      Private note <span className="optional">not in public ranking links</span>
      <textarea
        ref={itemNoteInput}
        rows={3}
        maxLength={4000}
        value={form.note}
        onChange={(event) => setForm({ ...form, note: event.target.value })}
        placeholder="Anything worth remembering?"
      />
    </label>
  );
  const opinionFields = (
    <section className="record-call-field" aria-label={`Your call for ${form.title.trim() || 'This one'}`}>
      <div className="item-editor-call-heading">
        <p className="field-label">
          Your call <span className="optional">optional</span>
        </p>
        <label className="capture-want">
          <input
            type="checkbox"
            checked={Boolean(form.wantToTry)}
            onChange={(e) => setForm({ ...form, wantToTry: e.target.checked })}
          />
          <BookmarkSimple size={18} weight={form.wantToTry ? 'fill' : 'regular'} aria-hidden="true" />
          Want to try
        </label>
      </div>
      <CallChoices
        value={form.wantToTry ? null : form.decision}
        disabled={Boolean(form.wantToTry)}
        onChange={(decision) => setForm({ ...form, decision })}
        label={`Your call for ${form.title.trim() || 'This one'}`}
      />
      <p className="record-call-hint">
        {form.wantToTry
          ? 'Add a call after you try it.'
          : form.decision
            ? 'Tap the selected call to clear it.'
            : 'No call selected.'}
      </p>
    </section>
  );
  const itemDates = (
    <details className="record-extras" open={Boolean(item?.startedOn || item?.endedOn)}>
      <summary>
        Dates <span>optional</span>
      </summary>
      <div className="date-pair">
        <label>
          From <span className="optional">optional</span>
          <input
            type="date"
            value={form.startedOn ?? ''}
            onChange={(event) => setForm({ ...form, startedOn: event.target.value || null })}
          />
        </label>
        <label>
          To <span className="optional">optional</span>
          <input
            type="date"
            value={form.endedOn ?? ''}
            onChange={(event) => setForm({ ...form, endedOn: event.target.value || null })}
          />
        </label>
      </div>
    </details>
  );
  const savedPhoto = item && (
    <details className="record-extras record-photo" open={item.hasPhoto}>
      <summary>
        Photo <span>optional · private</span>
      </summary>
      <PhotoControl kind="items" id={item.id} hasPhoto={item.hasPhoto} version={item.updatedAt} />
    </details>
  );
  const detailsFields = (
    <>
      <ItemDetailsFields
        collectionName={collectionName}
        type={form.type}
        context={form.context ?? emptyItemContext}
        items={items}
        compact={compact}
        onChange={(type, context) => setForm({ ...form, type, context })}
      />
      <ItemContextEditor
        listId={listId}
        value={form.context}
        customFirst={compact}
        onChange={(context) => setForm({ ...form, context })}
        basics
        locationInBasics={collectionDetailProfile(collectionName) === 'place'}
      />
    </>
  );
  const context = form.context;
  const brand = detailField(context, 'brand');
  const size = detailField(context, 'size');
  const customCount =
    context?.fields.filter(
      (field) => field !== brand && field !== size && field.name.trim() && field.value.trim(),
    ).length ?? 0;
  const detailsSummary =
    [
      itemBrand(context),
      context?.version,
      size?.value,
      pricePaid(context),
      customCount ? `${customCount} custom ${customCount === 1 ? 'detail' : 'details'}` : '',
      form.startedOn || form.endedOn ? 'Dates' : '',
      item?.hasPhoto ? 'Photo' : '',
      form.wantToTry ? 'Want to try' : '',
    ]
      .filter(Boolean)
      .join(' · ') || 'Brand, custom fields, dates, photo';

  return (
    <dialog
      className="editor-dialog item-editor-dialog"
      data-mobile-item-editor={compact ? '' : undefined}
      aria-labelledby={compact ? undefined : 'item-editor-title'}
      aria-label={compact ? item?.title : undefined}
      ref={dialog}
      onClose={(event) => {
        event.stopPropagation();
        // Ignore close events queued by Strict Mode cleanup if the dialog reopened.
        if (!dialog.current?.open) onClose();
      }}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) requestClose();
      }}
    >
      <div className="editor-inner">
        <div className="editor-head" data-save-sticky-header={compact ? '' : undefined}>
          <div>
            <h2 id="item-editor-title">{compact ? 'Edit item' : item ? item.title : 'Keep this one.'}</h2>
            {collectionName && <p className="page-context">{collectionName}</p>}
          </div>
          <button className="icon-button" aria-label="Close" onClick={requestClose}>
            <X size={22} />
          </button>
        </div>
        <form
          id={formId}
          className="editor-form record-form record-layout"
          onSubmit={saveItem}
          onInvalidCapture={(event) => {
            if (compact && event.target instanceof HTMLElement) {
              for (
                let detail = event.target.closest('details');
                detail;
                detail = detail.parentElement?.closest('details') ?? null
              )
                detail.open = true;
            }
          }}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !save.isPending) {
              event.preventDefault();
              event.currentTarget.requestSubmit();
            }
          }}
        >
          <div className="record-identity">
            <label>
              Name
              <input
                required
                autoFocus={!item}
                maxLength={120}
                value={form.title}
                onChange={(event) => {
                  setForm({ ...form, title: event.target.value });
                  onNameChange?.(event.target.value);
                }}
                placeholder="The thing you want to remember"
              />
            </label>
          </div>
          <div className="record-notes">
            {compact ? (
              <>
                <ItemTypeField
                  collectionName={collectionName}
                  items={items}
                  optional
                  value={form.type}
                  onChange={(type) => setForm({ ...form, type })}
                />
                {privateNote}
                <details
                  className="item-editor-more"
                  open={showMoreDetails}
                  onToggle={(event) => setShowMoreDetails(event.currentTarget.open)}
                >
                  <summary
                    onClick={(event) => {
                      const disclosure = event.currentTarget.parentElement;
                      requestAnimationFrame(() => {
                        const panel = dialog.current;
                        const head = panel?.querySelector<HTMLElement>('[data-save-sticky-header]');
                        if (
                          !panel ||
                          !head ||
                          !(disclosure instanceof HTMLDetailsElement) ||
                          !disclosure.open
                        )
                          return;
                        panel.scrollTop += Math.max(
                          0,
                          disclosure.getBoundingClientRect().top - head.getBoundingClientRect().bottom,
                        );
                      });
                    }}
                  >
                    <span>
                      <strong>More details</strong>
                      <small>{detailsSummary}</small>
                    </span>
                    <CaretDown size={16} aria-hidden="true" />
                  </summary>
                  <div className="item-editor-more-body">
                    {detailsFields}
                    {itemDates}
                    {opinionFields}
                  </div>
                </details>
              </>
            ) : (
              <>
                {privateNote}
                {opinionFields}
                <details
                  className="record-extras item-basic-details"
                  open={hasItemDetails(item?.type, item?.context)}
                >
                  <summary>
                    {collectionDetailProfile(collectionName) === 'product' || hasProductDetails(form.context)
                      ? 'Product details'
                      : 'Item details'}{' '}
                    <span>optional</span>
                  </summary>
                  {detailsFields}
                </details>
                {itemDates}
              </>
            )}
            {item && (form.expectedContextRevision ?? 0) !== (item.contextRevision ?? 0) && (
              <div role="alert">
                <p>Saved context changed elsewhere. Your context draft is still here.</p>
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setConfirmingContextReload(true)}
                >
                  Reload saved context
                </button>
              </div>
            )}
            {!item && (
              <>
                <DraftPhoto file={photo} onChange={setPhoto} disabled={save.isPending} />
                {photoDraft.status && (
                  <p className="draft-state" role="status">
                    {photoDraft.status}
                  </p>
                )}
              </>
            )}
          </div>
        </form>
        <div className="item-editor-secondary">
          {savedPhoto}
          {item && <MergedRecords item={item} />}
          {item && (
            <section className="item-history">
              <div className="panel-title">
                <h3>Revisits</h3>
                <span>
                  {history.length} {history.length === 1 ? 'log' : 'logs'}
                </span>
              </div>
              <form className="repeat-form" onSubmit={logAgain}>
                <input
                  type="date"
                  aria-label="Date"
                  required
                  disabled={addLog.isPending}
                  value={logDate}
                  onChange={(event) => {
                    const happenedOn = event.target.value;
                    revisit.setForm((prev) => ({ ...prev, happenedOn }));
                  }}
                />
                <input
                  ref={logNoteInput}
                  value={logNote}
                  maxLength={4000}
                  disabled={addLog.isPending}
                  aria-label="Note"
                  onChange={(event) => {
                    const note = event.target.value;
                    revisit.setForm((prev) => ({ ...prev, note }));
                  }}
                  placeholder="Anything worth remembering?"
                />
                <button className="button button-outline" disabled={addLog.isPending}>
                  <Plus size={17} /> Log again
                </button>
              </form>
              {hasRevisitChanges && revisit.status && (
                <p className="draft-state" role="status">
                  {revisit.status}
                </p>
              )}
              {addLog.isError && <p className="form-error">{addLog.error.message}</p>}
              <div className="history-list">
                {history.map((log) => (
                  <div key={log.id} className="history-row">
                    <span>{formatDate(log.happenedOn)}</span>
                    <div className="history-note">
                      <p>{log.note || 'No note'}</p>
                      <VisitContextReadout value={log.context} />
                    </div>
                    <div className="history-actions">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Edit log from ${formatDate(log.happenedOn)}`}
                        onClick={() => setEditingLog(log)}
                      >
                        <PencilSimple size={17} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Delete log from ${formatDate(log.happenedOn)}`}
                        onClick={() => setDeleteTarget({ kind: 'log', id: log.id, title: 'this log' })}
                      >
                        <Trash size={17} />
                      </button>
                    </div>
                  </div>
                ))}
                {!history.length && <p className="muted">Tried it again? Log a revisit.</p>}
              </div>
            </section>
          )}
          {item && (
            <button
              className="text-danger"
              onClick={() => setDeleteTarget({ kind: 'item', title: item.title })}
              disabled={remove.isPending}
            >
              Move to Trash
            </button>
          )}
          {remove.isError && <p className="form-error">{remove.error.message}</p>}
        </div>
        {deleteTarget && (
          <ConfirmDialog
            eyebrow="MOVE TO TRASH"
            title={`Move ${deleteTarget.title} to Trash?`}
            description={
              deleteTarget.kind === 'item'
                ? 'This moves the item, merged originals, attached logs and private photos to Trash for 30 days. Restored items return unranked.'
                : 'This moves the log and its private photo to Trash for 30 days.'
            }
            confirmLabel="Move to Trash"
            pending={deleteTarget.kind === 'item' ? remove.isPending : deleteLog.isPending}
            error={
              deleteTarget.kind === 'item'
                ? remove.isError
                  ? remove.error.message
                  : undefined
                : deleteLog.isError
                  ? deleteLog.error.message
                  : undefined
            }
            onConfirm={() => {
              if (deleteTarget.kind === 'item') remove.mutate();
              else deleteLog.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) });
            }}
            onClose={() => setDeleteTarget(null)}
          />
        )}
        {confirmingDiscard && (
          <ConfirmDialog
            eyebrow="DISCARD CHANGES"
            title="Leave without saving?"
            description="Your changes to this private record will be lost."
            cancelLabel="Keep editing"
            confirmLabel="Discard changes"
            onConfirm={() => {
              draft.clear();
              revisit.clear(initialLog);
              photoDraft.clear();
              setConfirmingDiscard(false);
              dialog.current?.close();
            }}
            onClose={() => setConfirmingDiscard(false)}
          />
        )}
        {confirmingContextReload && item && (
          <ConfirmDialog
            title="Replace this context draft?"
            description="This loads the latest saved context and replaces your local context edits. Your name, note, dates and call edits stay in place."
            confirmLabel="Reload saved context"
            onConfirm={() => {
              setForm({
                ...form,
                context: item.context ?? emptyItemContext,
                expectedContextRevision: item.contextRevision ?? 0,
              });
              setConfirmingContextReload(false);
            }}
            onClose={() => setConfirmingContextReload(false)}
          />
        )}
        {editingLog && (
          <CollectionLogEditor log={editingLog} listId={listId} onClose={() => setEditingLog(null)} />
        )}
      </div>
      <DialogSaveFooter className="record-save">
        {save.isError && (
          <p className="form-error" role="alert">
            {draft.savedId.current
              ? 'Record saved. Retry to finish saving changes or the photo; it will not create a duplicate. '
              : ''}
            {save.error.message}
          </p>
        )}
        <button
          type="submit"
          form={formId}
          className="button button-accent"
          disabled={
            !online ||
            !photoDraft.ready ||
            !form.title.trim() ||
            save.isPending ||
            Boolean(item && !hasItemChanges)
          }
        >
          {save.isPending ? 'Saving…' : item ? 'Save changes' : 'Save item'}
        </button>
        {draft.status && (
          <span className="draft-state" role="status">
            {draft.status}
          </span>
        )}
        {!save.isPending && !save.isError && (hasItemChanges || (item && !(compact && onSaved))) && (
          <span role="status">{hasItemChanges ? 'Unsaved changes.' : 'Saved.'}</span>
        )}
      </DialogSaveFooter>
    </dialog>
  );
}

function fromItem(item: Item): ItemInput {
  return {
    context: item.context ?? emptyItemContext,
    expectedContextRevision: item.contextRevision ?? 0,
    wantToTry: item.wantToTry ?? false,
    title: item.title,
    type: item.type,
    note: item.note,
    decision: item.decision,
    startedOn: item.startedOn,
    endedOn: item.endedOn,
  };
}

function cleanItemInput(input: ItemInput): ItemInput {
  return { ...input, title: input.title.trim(), type: input.type.trim(), note: input.note.trim() };
}
