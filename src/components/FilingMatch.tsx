import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { useRef, useState } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { InboxEntry, MergeTarget } from '../shared/inbox';
import type { Item, ListSummary } from '../shared/models';
import { CallBadge } from './PersonalCall';

type Match = {
  entry: InboxEntry;
  item: Item;
  target: ListSummary;
  disabled: boolean;
  onMerge: (match: MergeTarget) => void;
};

function Pair({ entry, item, target }: Pick<Match, 'entry' | 'item' | 'target'>) {
  const list = useQuery({
    queryKey: ['list', target.id],
    queryFn: () => api.list(target.id),
    enabled: target.rankedCount > 0,
    retry: false,
  });
  const rank = (list.data?.list.rankedIds.indexOf(item.id) ?? -1) + 1;
  const records = [
    {
      name: 'Unfiled',
      count: (entry.visits?.length ?? 0) + Number(!!entry.memory),
      record: entry,
      photo: entry.photo?.available ? '/api/inbox/' + entry.id + '/photo?v=' + entry.revision : '',
    },
    {
      name: target.name,
      count: item.logCount,
      record: item,
      photo: item.hasPhoto ? '/api/items/' + item.id + '/photo?v=' + item.updatedAt : '',
    },
  ];
  return (
    <div className="rv-pair">
      {records.map(({ name, count, record, photo }) => (
        <div key={record.id}>
          {photo && <img src={photo} alt="" />}
          <div>
            <small>{name}</small>
            {record.context?.location && <small>{record.context.location}</small>}
            <strong>
              {count} {count === 1 ? 'visit' : 'visits'}
              {record.id === item.id && rank > 0 && ' · #' + rank}
            </strong>
            {record.decision ? (
              <CallBadge value={record.decision} />
            ) : (
              <small>{record.wantToTry ? 'Want to try' : 'No call'}</small>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function MergeDialog({ match, close }: { match: Match; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useModalDialog(dialog);
  const { item, target, entry, disabled, onMerge } = match;
  const count = item.logCount + (entry.visits?.length ?? 0) + Number(!!entry.memory);
  return (
    <dialog
      ref={dialog}
      className="rv-dialog rv-wide"
      aria-label="Review merge"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <div className="rv-wrap">
        <header>
          <h2>Merge into {item.title}?</h2>
        </header>
        <div className="rv-body">
          <Pair {...match} />
          <div className="rv-after">
            <strong>
              {count} {count === 1 ? 'visit' : 'visits'} together
            </strong>
            <p>
              The item in {target.name} keeps its rank, cover and overall call. Both originals keep their
              notes and photos.
            </p>
          </div>
          {entry.note && (
            <div className="rv-original">
              <small>Saved with the Unfiled history</small>
              <p>“{entry.note}”</p>
            </div>
          )}
          <p className="rv-hint">
            Undo separates this find and its visits into an unranked item in {target.name}. You can also
            separate it later from the item.
          </p>
        </div>
        <footer>
          <button type="button" className="button button-outline" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="button button-accent"
            disabled={disabled}
            onClick={() => {
              close();
              onMerge({ id: item.id, updatedAt: item.updatedAt });
            }}
          >
            Merge items
          </button>
        </footer>
      </div>
    </dialog>
  );
}

export function FilingMatch({ onSeparate, ...match }: Match & { onSeparate?: () => void }) {
  const [review, setReview] = useState<Match | null>(null);
  const { entry, item, target, disabled } = match;
  const a = entry.context.location.trim().toLocaleLowerCase(),
    b = item.context?.location.trim().toLocaleLowerCase();
  const different = !!(a && b && a !== b);
  return (
    <div className="rv-merge">
      <h3>
        “{item.title}” is already in {target.name}.
      </h3>
      <Pair {...match} />
      {different && <p>Different locations. Keep them separate if these are different places.</p>}
      <div className="rv-options">
        <button
          type="button"
          aria-haspopup="dialog"
          className={different ? 'button button-outline' : 'button button-accent'}
          disabled={disabled}
          onClick={() => setReview(match)}
        >
          Review merge
        </button>
        {onSeparate && (
          <button
            type="button"
            className={different ? 'button button-accent' : 'button button-outline'}
            aria-label="File as a separate item"
            disabled={disabled}
            onClick={onSeparate}
          >
            File separately
          </button>
        )}
      </div>
      {review && (
        <MergeDialog
          match={{
            ...review,
            disabled:
              disabled ||
              entry.revision !== review.entry.revision ||
              item.updatedAt !== review.item.updatedAt,
          }}
          close={() => setReview(null)}
        />
      )}
    </div>
  );
}
