import { ArrowRight, CaretDown, FolderPlus, X } from '@phosphor-icons/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { FilingMatch } from './FilingMatch';
import type { InboxEntry, MergeTarget } from '../shared/inbox';
import type { Item, ListSummary } from '../shared/models';
import { RecallCover } from './RecallCover';
import { useModalDialog } from '../hooks/useModalDialog';
import { InlineCollectionCreate } from './InlineCollectionCreate';
import { recordHref } from '../shared/record-links';

type Destination = 'all' | 'new';

interface FilingOptions {
  entry: InboxEntry;
  collections: ListSummary[];
  disabled: boolean;
  creating: boolean;
  onFile: (target: ListSummary) => void;
  onBusyChange: (busy: boolean) => void;
}

function FilingDialog({
  entry,
  collections,
  disabled,
  creating,
  onFile,
  onBusyChange,
  initial,
  onClose,
}: FilingOptions & { initial: Destination; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(initial === 'new');
  useModalDialog(ref);
  useLayoutEffect(() => {
    if (adding) ref.current?.querySelector('input')?.focus();
  }, [adding]);
  return (
    <dialog
      ref={ref}
      className="wu-dialog"
      aria-label={`File ${entry.title}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!creating) onClose();
      }}
      onClick={(event) => {
        if (!creating && event.target === ref.current) onClose();
      }}
    >
      <div>
        <header className="spread">
          <h2>{entry.title}</h2>
          <button type="button" aria-label="Close" disabled={creating} onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {adding ? (
          <InlineCollectionCreate
            lists={collections}
            open
            onOpenChange={(open) => {
              if (!open) onClose();
            }}
            onCreated={onFile}
            disabled={disabled}
            onBusyChange={onBusyChange}
            submitLabel="Create & file"
            existingLabel="File here"
          />
        ) : (
          <>
            <p className="muted">Choose a collection</p>
            {collections.map((list) => (
              <button
                type="button"
                className="wu-destination"
                key={list.id}
                disabled={disabled}
                onClick={() => {
                  onClose();
                  onFile(list);
                }}
              >
                <RecallCover list={list} />
                <span>{list.name}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            ))}
            <button type="button" className="plain" disabled={disabled} onClick={() => setAdding(true)}>
              <FolderPlus size={17} aria-hidden="true" /> New collection
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

export function InboxFileActions({
  entry,
  collections,
  disabled,
  creating,
  checking,
  error,
  duplicate,
  onFile,
  onCancelDuplicate,
  onFileSeparate,
  onMerge,
  onBusyChange,
}: FilingOptions & {
  checking: boolean;
  error: string;
  duplicate: { item: Item; target: ListSummary } | null;
  onCancelDuplicate: () => void;
  onFileSeparate: () => void;
  onMerge: (merge: MergeTarget) => void;
}) {
  const [destination, setDestination] = useState<Destination | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const existing = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    if (duplicate) existing.current?.focus();
    else if (error) newButton.current?.focus();
  }, [duplicate, error]);
  // Related names are suggestions only; filing always requires choosing a destination.
  const key = entry.type.trim().toLocaleLowerCase();
  const suggested = [...collections]
    .sort(
      (a, b) =>
        Number(!!key && b.name.toLocaleLowerCase().includes(key)) -
        Number(!!key && a.name.toLocaleLowerCase().includes(key)),
    )
    .slice(0, 3);
  return (
    <div className="wu-file" role="group" aria-label={`File ${entry.title}`}>
      <div className="spread wu-file-header">
        <span className="meta">File in</span>
        <button
          ref={newButton}
          type="button"
          className="flex"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => setDestination('new')}
        >
          <FolderPlus size={17} aria-hidden="true" /> New collection
        </button>
      </div>
      {!duplicate && suggested.length > 0 && (
        <div className="wu-chips">
          {suggested.map((list) => (
            <button type="button" key={list.id} disabled={disabled} onClick={() => onFile(list)}>
              <RecallCover list={list} className="wu-chip-cover" />
              <span>{list.name}</span>
            </button>
          ))}
          {collections.length > suggested.length && (
            <button
              type="button"
              className="wu-more"
              aria-label="More collections"
              aria-haspopup="dialog"
              disabled={disabled}
              onClick={() => setDestination('all')}
            >
              More <CaretDown size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {destination && (
        <FilingDialog
          entry={entry}
          collections={collections}
          disabled={disabled}
          creating={creating}
          initial={destination}
          onBusyChange={onBusyChange}
          onFile={onFile}
          onClose={() => setDestination(null)}
        />
      )}
      {checking && (
        <p className="quick-entry-helper" role="status">
          Checking this collection…
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error} Choose a collection to try again.
        </p>
      )}
      {duplicate && (
        <div className="rv-match">
          <FilingMatch
            {...duplicate}
            entry={entry}
            disabled={disabled}
            onMerge={onMerge}
            onSeparate={onFileSeparate}
          />
          <div className="data-actions">
            <Link ref={existing} to={recordHref(duplicate.item.listId, 'item', duplicate.item.id)}>
              Open existing item
            </Link>

            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onCancelDuplicate();
                newButton.current?.focus();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
