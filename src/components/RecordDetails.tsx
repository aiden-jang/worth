import {
  ArrowsInSimple,
  ArrowsOutSimple,
  CaretDown,
  Check,
  LockSimple,
  PencilSimple,
  Plus,
  X,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import { useSaveItemOpinion } from '../hooks/useSaveItemOpinion';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { formatDate } from '../format';
import { InboxVisitEditor, VisitReceipt } from './InboxVisitEditor';
import { inboxHistory, type InboxEntry, type InboxVisit } from '../shared/inbox';
import type { Item, ItemDecision, Log } from '../shared/models';
import { callAsides, decisionLabel, noCallAside } from '../shared/decisions';
import { collectionFolderTone } from '../shared/starter-covers';
import { entryDetails } from '../shared/visit-context';
import { formatActivityMetric } from '../shared/workouts';
import { CallBadge, CallChoices, CallFace, Reaction } from './PersonalCall';
import { BlankSlips } from './BlankSlips';
import { GalleryPhoto } from './GalleryPhoto';
import { ItemContextReadout } from './ItemContextReadout';
import { ItemDetailsReadout } from './ItemDetailsReadout';
import { VisitContextReadout } from './VisitContext';
import { PlanReviewDialog } from './PlanReviewDialog';
import { experienceCopy } from '../shared/experience-copy';
import { TryReview } from './TryReview';
import '../record-details.css';
import '../photo-gallery.css';

export type SavedRecordDetails =
  | { kind: 'item'; item: Item; logs: Log[]; rank?: number }
  | { kind: 'log'; log: Log; item?: Item }
  | { kind: 'inbox'; entry: InboxEntry };

export function RecordDetails({
  record,
  listName,
  onClose,
  onEdit,
  focusedVisit: linkedVisit,
  onFile,
  onOpenLog,
  restoreFocus,
  compactNoCall = false,
  fromCollection = false,
  showSaveConfirmation = false,
}: {
  record: SavedRecordDetails;
  listName: string;
  onClose: () => void;
  onEdit: () => void;
  focusedVisit?: string | null;
  onFile?: () => void;
  onOpenLog?: (id: string) => void;
  restoreFocus?: () => HTMLElement | null | undefined;
  compactNoCall?: boolean;
  fromCollection?: boolean;
  showSaveConfirmation?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opinionTrigger = useRef<HTMLButtonElement>(null);
  const opinionEditor = useRef<HTMLElement>(null);
  const headingId = useId();
  const opinionId = useId();
  const savedStatusId = useId();
  const [repeat, setRepeat] = useState(false);
  const [savedEntry, setSavedEntry] = useState(false);
  const [newVisit, setNewVisit] = useState<string>();
  const focusedVisit = newVisit ?? linkedVisit;
  const [editingVisit, setEditingVisit] = useState<{ visit: InboxVisit; revision: number } | null>(null);
  const [receipt, setReceipt] = useState<{ trashed?: string } | null>(null);
  const [historyCount, setHistoryCount] = useState(50);
  const [oldestFirst, setOldestFirst] = useState(false);
  const [opinionDraft, setOpinionDraft] = useState<ItemDecision | null | undefined>();
  const opinionSave = useSaveItemOpinion();
  const source = record.kind === 'item' ? record.item : record.kind === 'log' ? record.log : record.entry;
  const title = source.title || (record.kind === 'log' ? record.item?.title : '') || 'Saved experience';
  const item = record.kind === 'log' ? null : (source as Item | InboxEntry);
  const editableItem = item && !item.wantToTry ? item : null;
  const editingOpinion = editableItem !== null && opinionDraft !== undefined;
  const showCall = item && (!compactNoCall || item.decision || editingOpinion || fromCollection);
  const rank = record.kind === 'item' ? record.rank : undefined;
  const logs =
    record.kind === 'item'
      ? record.logs
          .filter((log) => log.itemId === source.id || record.item.mergedIds?.includes(log.itemId ?? ''))
          .sort((a, b) => b.happenedOn.localeCompare(a.happenedOn) || b.createdAt - a.createdAt)
      : [];
  const visitTarget = useRef<HTMLElement>(null);
  const inboxVisits =
    record.kind === 'inbox' && record.entry.visits?.length ? inboxHistory(record.entry) : [];
  const timeline = record.kind === 'item' ? logs : inboxVisits;
  // Order the entire history before paging and locating a linked visit.
  const canSort = timeline.length >= 4;
  const history = canSort && oldestFirst ? [...logs].reverse() : logs;
  const visits = canSort && oldestFirst ? [...inboxVisits].reverse() : inboxVisits;
  const order = canSort && (
    <div className="record-reader-order">
      <span>
        {formatDate(timeline[timeline.length - 1].happenedOn)} – {formatDate(timeline[0].happenedOn)}
      </span>
      <select
        aria-label="Experience order"
        value={oldestFirst ? 'oldest' : 'newest'}
        onChange={(event) => setOldestFirst(event.target.value === 'oldest')}
      >
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
      </select>
    </div>
  );
  if (order && oldestFirst) timeline.reverse();
  const originalPhoto =
    record.kind === 'inbox' && record.entry.photo?.available
      ? `/api/inbox/${source.id}/photo?v=${record.entry.revision}`
      : undefined;
  const visitPhoto = (v: (typeof visits)[number]) =>
    v.original ? originalPhoto : `/api/inbox-visits/${v.id}/photo?v=${v.photo?.id}`;
  const standaloneMemory = record.kind === 'inbox' && !visits.length ? record.entry.memory : null;
  const focusedIndex =
    record.kind === 'item'
      ? history.findIndex((log) => log.id === focusedVisit)
      : visits.findIndex((v) => v.id === focusedVisit);
  const newVisitReady = newVisit !== undefined && focusedIndex >= 0;
  const visibleVisits = Math.max(historyCount, focusedIndex + 1);
  const shownVisits = visits.slice(0, visibleVisits);
  const hasHistory = history.length > 0 || visits.length > 0;
  // The find and its original experience share a note. Show it alongside
  // that visit's reaction once the row is present, including after paging.
  const privateNote =
    source.note && !shownVisits.some((v) => v.original) ? (
      <section className="record-reader-note">
        <h3>{showCall && <LockSimple size={14} aria-hidden="true" />}Private note</h3>
        <p>{source.note}</p>
      </section>
    ) : null;
  useModalDialog(
    dialog,
    restoreFocus ??
      (() =>
        [...document.querySelectorAll<HTMLElement>('[data-item-id], [data-inbox-id], [data-log-id]')]
          .find(
            (entry) => (entry.dataset.itemId ?? entry.dataset.inboxId ?? entry.dataset.logId) === source.id,
          )
          ?.querySelector<HTMLElement>(':scope > button')),
  );

  // Focus the linked entry after opening the modal, once per destination.
  // Editing another row or expanding history must leave the user in place.
  useLayoutEffect(() => {
    const target = visitTarget.current;
    if (!target || !focusedVisit) return;
    const group = target.closest<HTMLDetailsElement>('details.record-reader-history');
    if (group) group.open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: newVisitReady ? 'center' : 'nearest' });
  }, [source.id, focusedVisit, newVisitReady]);

  // The trigger and editor replace each other. A frame can run before React
  // commits the replacement after a save, so focus it in the layout phase.
  const wasEditingOpinion = useRef(false);
  useLayoutEffect(() => {
    if (editingOpinion) {
      const editor = opinionEditor.current;
      const selected = editor?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      (selected ?? editor?.querySelector('button'))?.focus();
    } else if (wasEditingOpinion.current) {
      opinionTrigger.current?.focus({ preventScroll: true });
    }
    wasEditingOpinion.current = editingOpinion;
  }, [editingOpinion]);

  function openOpinion() {
    if (!editableItem) return;
    opinionSave.reset();
    setOpinionDraft(editableItem.decision);
  }

  function closeOpinion() {
    setOpinionDraft(undefined);
  }

  function changeOpinion(value: ItemDecision | null) {
    opinionSave.reset();
    setOpinionDraft(value);
  }

  function saveOpinion() {
    if (
      !editableItem ||
      opinionDraft === undefined ||
      opinionDraft === editableItem.decision ||
      opinionSave.isPending
    )
      return;
    opinionSave.mutate({ item: editableItem, decision: opinionDraft }, { onSuccess: closeOpinion });
  }

  function dismissFromKeyboard() {
    if (opinionSave.isPending) return;
    if (editingOpinion) closeOpinion();
    else onClose();
  }

  const opinionAction = editableItem && !editingOpinion && (
    <button className="record-reader-change-opinion" ref={opinionTrigger} type="button" onClick={openOpinion}>
      <PencilSimple size={15} aria-hidden="true" />{' '}
      {editableItem.decision || !compactNoCall ? 'Change opinion' : 'Add opinion'}
    </button>
  );
  return createPortal(
    <dialog
      ref={dialog}
      className={`editor-dialog record-reader${hasHistory ? ' visual-log' : ''}`}
      data-collection-reader={fromCollection ? '' : undefined}
      aria-labelledby={headingId}
      aria-describedby={showSaveConfirmation || savedEntry ? savedStatusId : undefined}
      onClose={(event) => {
        event.stopPropagation();
        if (!dialog.current?.open) onClose();
      }}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        dismissFromKeyboard();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        event.preventDefault();
        dismissFromKeyboard();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !opinionSave.isPending) onClose();
      }}
    >
      <div className="editor-inner">
        <header className="record-reader-heading">
          <p data-folder={collectionFolderTone(listName)}>
            {item?.type
              ? `${listName} · ${item.type}`
              : `${record.kind === 'log' ? 'Saved experience' : 'Saved find'} · ${listName}`}
          </p>
          <button
            className="icon-button record-reader-close"
            type="button"
            aria-label="Close details"
            autoFocus
            disabled={opinionSave.isPending}
            onClick={onClose}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        {savedEntry && (
          <p id={savedStatusId} role="status" className="record-reader-save-status">
            <Check size={16} aria-hidden="true" /> Entry saved
          </p>
        )}
        {showSaveConfirmation && !savedEntry && (
          <p className="record-reader-save-status" id={savedStatusId} role="status">
            <Check size={16} aria-hidden="true" /> Changes saved
          </p>
        )}
        <div className="record-reader-layout">
          {record.kind === 'item' && record.item.hasPhoto && <SavedPhotos kind="items" id={source.id} />}
          {record.kind === 'log' && record.log.hasPhoto && <SavedPhotos kind="logs" id={source.id} />}
          {originalPhoto && (
            <div className="record-reader-photos">
              <img className="record-reader-photo" src={originalPhoto} alt={`Saved photo for ${title}`} />
              <PhotoToggle />
            </div>
          )}
          <div className="record-reader-main">
            <h2 id={headingId}>{title}</h2>
            {rank && (
              <p className="record-reader-rank">
                Ranked #{String(rank).padStart(2, '0')} in {listName}
              </p>
            )}
            {record.kind === 'item' && record.item.wantToTry && (
              <TryReview
                key={record.item.id}
                target={{ kind: 'item', id: record.item.id }}
                listName={listName}
              />
            )}
            {record.kind === 'inbox' && record.entry.wantToTry && (
              <TryReview
                key={record.entry.id}
                target={{ kind: 'inbox', id: record.entry.id }}
                listName={listName}
              />
            )}
            {showCall && (
              <aside className="opinion-slip record-reader-call" aria-label="Your saved call">
                <div className="opinion-slip-verdict" aria-live={editableItem ? 'polite' : undefined}>
                  {item.decision ? (
                    <CallFace value={item.decision} arms />
                  ) : (
                    <BlankSlips className="undecided-slips" />
                  )}
                  <div>
                    {(hasHistory || standaloneMemory) && <small className="overall">Overall call</small>}
                    <strong>{item.decision ? `${decisionLabel(item.decision)}.` : 'Undecided.'}</strong>
                    {!privateNote && <span>{item.decision ? callAsides[item.decision] : noCallAside}</span>}
                  </div>
                </div>
                {privateNote}
                {opinionAction}
                {editingOpinion && (
                  <section
                    ref={opinionEditor}
                    className="record-reader-opinion-editor"
                    aria-labelledby={opinionId}
                  >
                    <h3 id={opinionId} className="sr-only">
                      Change opinion
                    </h3>
                    <CallChoices
                      label="Choose an opinion"
                      value={opinionDraft}
                      disabled={opinionSave.isPending}
                      onChange={changeOpinion}
                    />
                    {opinionSave.isError && (
                      <p className="form-error" role="alert">
                        {opinionSave.error.message}
                      </p>
                    )}
                    <div className="record-reader-opinion-actions">
                      <button
                        className="record-reader-no-opinion"
                        type="button"
                        aria-pressed={opinionDraft === null}
                        disabled={opinionSave.isPending}
                        onClick={() => changeOpinion(null)}
                      >
                        No opinion
                      </button>
                      <div>
                        <button type="button" disabled={opinionSave.isPending} onClick={closeOpinion}>
                          Cancel
                        </button>
                        <button
                          className="record-reader-save-opinion"
                          type="button"
                          disabled={opinionSave.isPending || opinionDraft === editableItem.decision}
                          onClick={saveOpinion}
                        >
                          {opinionSave.isPending ? 'Saving…' : 'Save opinion'}
                        </button>
                      </div>
                    </div>
                  </section>
                )}
              </aside>
            )}
            <div className="record-reader-content">
              {!showCall && item && privateNote}
              {!showCall && opinionAction}
              {record.kind === 'item' && history.length > 0 && (
                <details className="record-reader-history" open>
                  <summary>
                    <h3>
                      Experiences <span>{history.length}</span>
                      <CaretDown size={17} aria-hidden="true" />
                    </h3>
                  </summary>
                  {order}
                  <ol>
                    {history.slice(0, visibleVisits).map((log) => (
                      <li key={log.id}>
                        <button
                          type="button"
                          className="record-reader-history-link moment"
                          ref={
                            log.id === focusedVisit
                              ? (node) => {
                                  visitTarget.current = node;
                                }
                              : undefined
                          }
                          disabled={opinionSave.isPending}
                          onClick={() => onOpenLog?.(log.id)}
                        >
                          <span className="stamp">
                            <time dateTime={log.happenedOn}>{formatDate(log.happenedOn)}</time>
                            {log.context?.reaction && <Reaction value={log.context.reaction} />}
                          </span>
                          <span className="memo">
                            {log.note || entryDetails(log.context) || 'View experience'}
                          </span>
                          {log.hasPhoto && (
                            <img
                              loading="lazy"
                              alt=""
                              src={`/api/logs/${log.id}/photo`}
                              onError={(event) => {
                                event.currentTarget.hidden = true;
                              }}
                            />
                          )}
                        </button>
                      </li>
                    ))}
                  </ol>
                  {history.length > visibleVisits && (
                    <button
                      className="button button-outline record-reader-history-more"
                      type="button"
                      onClick={() => setHistoryCount(visibleVisits + 50)}
                    >
                      Show more experiences
                    </button>
                  )}
                </details>
              )}
              {visits.length > 0 && onFile && (
                <button type="button" className="button button-outline" onClick={onFile}>
                  File in a collection
                </button>
              )}
              {editingVisit && record.kind === 'inbox' && (
                <InboxVisitEditor
                  {...editingVisit}
                  entry={record.entry}
                  onClose={() => setEditingVisit(null)}
                  onSaved={(trashed) => {
                    setEditingVisit(null);
                    setReceipt({ trashed });
                  }}
                />
              )}
              {receipt && <VisitReceipt key={receipt.trashed ?? 'saved'} trashed={receipt.trashed} />}
              {visits.length > 0 && (
                <details className="record-reader-history" open>
                  <summary>
                    <h3>
                      Experiences <span>{visits.length}</span>
                      <CaretDown size={17} aria-hidden="true" />
                    </h3>
                  </summary>
                  {order}
                  <ol>
                    {shownVisits.map((v) => (
                      <li key={v.id} className="rv-visit">
                        <details className="unfiled-moment" open={v.id === focusedVisit}>
                          <summary
                            ref={v.id === focusedVisit ? visitTarget : undefined}
                            className="record-reader-history-link moment"
                          >
                            <span className="stamp">
                              {v.original && <span className="sr-only">Original entry</span>}
                              <time dateTime={v.happenedOn}>{formatDate(v.happenedOn)}</time>
                              {v.context.reaction && <Reaction value={v.context.reaction} />}
                            </span>
                            <span className="memo">{v.note || entryDetails(v.context) || 'View entry'}</span>
                            {v.photo?.available && <img loading="lazy" alt="" src={visitPhoto(v)} />}
                          </summary>
                          <div>
                            {v.note && <p>{v.note}</p>}
                            {(v.context.order || v.context.location || v.context.version) && (
                              <VisitContextReadout value={v.context} />
                            )}
                            {v.photo?.available ? (
                              <img loading="lazy" alt="Saved with this entry" src={visitPhoto(v)} />
                            ) : (
                              v.photo && <p>Photo unavailable in this records-only copy.</p>
                            )}
                            {!v.note &&
                              !v.photo &&
                              !v.context.order &&
                              !v.context.location &&
                              !v.context.version && <p>No note or photo saved.</p>}
                          </div>
                        </details>
                        {record.kind === 'inbox' && (
                          <button
                            type="button"
                            className="rv-pen"
                            aria-label={
                              (v.original ? 'Edit original entry from ' : 'Edit visit from ') +
                              formatDate(v.happenedOn)
                            }
                            onClick={
                              v.original
                                ? onEdit
                                : () => setEditingVisit({ visit: v, revision: record.entry.revision })
                            }
                          >
                            <PencilSimple size={19} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                  {visits.length > visibleVisits && (
                    <button
                      type="button"
                      className="button button-outline record-reader-history-more"
                      onClick={() => setHistoryCount(visibleVisits + 50)}
                    >
                      Show more experiences
                    </button>
                  )}
                </details>
              )}
              {item && <ItemDetailsReadout item={item} />}
              {record.kind === 'log' && (
                <>
                  <p className="record-reader-date">{formatDate(record.log.happenedOn)}</p>
                  {record.log.exerciseSets?.length ? (
                    <table className="record-reader-sets">
                      <caption>Recorded sets</caption>
                      <thead>
                        <tr>
                          <th>Set</th>
                          <th>Reps</th>
                          <th>Weight</th>
                        </tr>
                      </thead>
                      <tbody>
                        {record.log.exerciseSets.map((set, index) => (
                          <tr key={index}>
                            <th>{index + 1}</th>
                            <td>{set.reps ?? 'Not recorded'}</td>
                            <td>
                              {set.weight === null
                                ? 'Bodyweight'
                                : `${set.weight} ${record.log.weightUnit ?? '(unit not recorded)'}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    formatActivityMetric(record.log) && <p>{formatActivityMetric(record.log)}</p>
                  )}
                  {!!record.log.exerciseSets?.length && !!record.log.measurements?.length && (
                    <dl className="record-reader-dates">
                      {record.log.measurements.map((measurement, index) => (
                        <div key={index}>
                          <dt>{measurement.name}</dt>
                          <dd>
                            {measurement.value}
                            {measurement.unit ? ` ${measurement.unit}` : ''}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <VisitContextReadout value={record.log.context} />
                </>
              )}
              {!item && privateNote}
              {item && (
                <>
                  {(item.wantToTry || item.revisitQueued) && (
                    <p className="record-reader-flags">
                      {item.tried && <span>Tried</span>}
                      {item.wantToTry && <span>Want to try</span>}
                      {item.revisitQueued && <span>Revisit queue</span>}
                    </p>
                  )}
                  {(item.startedOn || item.endedOn) && (
                    <dl className="record-reader-dates">
                      {item.startedOn && (
                        <div>
                          <dt>Started</dt>
                          <dd>{formatDate(item.startedOn)}</dd>
                        </div>
                      )}
                      {item.endedOn && (
                        <div>
                          <dt>Finished</dt>
                          <dd>{formatDate(item.endedOn)}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                  <ItemContextReadout value={item.context} />
                </>
              )}
              {standaloneMemory && (
                <section
                  className="record-reader-note"
                  ref={focusedVisit === source.id ? visitTarget : undefined}
                  tabIndex={-1}
                  aria-label="Original experience"
                >
                  <h3>Experience</h3>
                  <p>{formatDate(standaloneMemory.happenedOn)}</p>
                  {standaloneMemory.reaction && <CallBadge value={standaloneMemory.reaction} />}
                </section>
              )}
              {record.kind === 'inbox' && record.entry.photo && !record.entry.photo.available && (
                <p className="muted">The photo original isn’t available in this records-only copy.</p>
              )}
            </div>
          </div>
        </div>
        <footer className="record-reader-actions">
          <button
            className="button button-outline record-reader-edit"
            type="button"
            disabled={opinionSave.isPending}
            onClick={onEdit}
          >
            <PencilSimple size={18} aria-hidden="true" /> Edit
          </button>
          {item && !item.wantToTry && (
            <button
              className="button button-accent"
              type="button"
              disabled={opinionSave.isPending}
              onClick={() => {
                setSavedEntry(false);
                setRepeat(true);
              }}
            >
              <Plus size={18} aria-hidden="true" /> {experienceCopy(item.type, listName).again}
            </button>
          )}
        </footer>

        {repeat && record.kind !== 'log' && (
          <PlanReviewDialog
            target={{ kind: record.kind, id: source.id }}
            listName={listName}
            repeat
            backLabel="Back to item"
            onClose={() => setRepeat(false)}
            onSaved={(_record, _visit, id) => {
              setRepeat(false);
              setNewVisit(id);
              setSavedEntry(true);
            }}
          />
        )}
      </div>
    </dialog>,
    document.body,
  );
}

// The compact crop is reversible. Keep annotation coordinates in the original image frame.
function PhotoToggle() {
  const [full, setFull] = useState(false);
  return (
    <button
      type="button"
      className="record-reader-photo-toggle"
      aria-label="Show full photo"
      aria-pressed={full}
      onClick={() => setFull(!full)}
    >
      {full ? (
        <ArrowsInSimple size={18} aria-hidden="true" />
      ) : (
        <ArrowsOutSimple size={18} aria-hidden="true" />
      )}
    </button>
  );
}

function SavedPhotos({ kind, id }: { kind: 'items' | 'logs'; id: string }) {
  const photos = useQuery({ queryKey: ['photo-gallery', kind, id], queryFn: () => api.gallery(kind, id) });
  const entries = photos.data?.gallery.entries;
  const single =
    entries?.length === 1 &&
    !photos.isError &&
    entries[0].source.available &&
    !entries[0].arrows.length &&
    !entries[0].caption;
  return (
    <section className="record-reader-photos">
      <h3 className="sr-only">Private photos</h3>
      {photos.isPending && <p role="status">Opening saved photos…</p>}
      {photos.isError && (
        <p role="alert">
          Photos couldn’t load.{' '}
          <button className="button button-outline" onClick={() => void photos.refetch()}>
            Try again
          </button>
        </p>
      )}
      {entries?.map((entry, index) =>
        entry.source.available ? (
          <GalleryPhoto
            key={entry.id}
            kind={kind}
            recordId={id}
            entry={entry}
            number={index + 1}
            showCaption
          />
        ) : (
          <p key={entry.id}>Photo {index + 1} isn’t available in this records-only copy.</p>
        ),
      )}
      {single && <PhotoToggle />}
    </section>
  );
}
