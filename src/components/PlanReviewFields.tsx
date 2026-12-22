import { CalendarBlank, Camera, X } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState } from 'react';
import { formatDate, today } from '../format';
import type { PlanDraft } from '../hooks/useSaveTried';
import type { InboxEntry } from '../shared/inbox';
import type { Item } from '../shared/models';
import { CallChoices } from './PersonalCall';
import { experienceCopy } from '../shared/experience-copy';
import '../plan-review.css';

export function planSaveLabel(
  draft: PlanDraft,
  save: { isPending: boolean; isError: boolean },
  noun: string,
) {
  if (save.isPending) return 'Saving…';
  if (save.isError) return 'Retry save';
  if (!draft.visit) return 'Mark as tried';
  return draft.repeat || noun !== 'visit' ? 'Save ' + noun : 'Save visit & mark tried';
}

function PhotoPreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return (
    <>
      <img src={url} alt="" />
      <span>
        <X aria-hidden="true" />
      </span>
    </>
  );
}

export function PlanReviewFields({
  record,
  context,
  listName,
  draft,
  disabled,
  onChange,
}: {
  record: Item | InboxEntry;
  context: string;
  listName?: string;
  draft: PlanDraft;
  disabled: boolean;
  onChange: (value: PlanDraft) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dateId = useId(),
    noteId = useId();
  const copy = experienceCopy(record.type, listName);
  const detail = copy.detail;
  const filed = 'listId' in record;
  const photo = filed ? record.hasPhoto : record.photo?.available;
  const { visit, reaction, useAsOverall } = draft;
  const label = visit ? 'This time' : 'Overall call';
  function edit(patch: Partial<PlanDraft>) {
    onChange({ ...draft, ...patch, key: crypto.randomUUID() });
  }

  return (
    <section className="quick-plan-review" aria-label={`Review ${record.title}`}>
      <div className="kept">
        {photo && (
          <img
            alt=""
            src={`/api/${filed ? 'items' : 'inbox'}/${record.id}/photo`}
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        )}
        <div>
          <div className="source">
            <span>{context}</span>
            {context && ' · '}Saved {formatDate(new Date(record.createdAt).toISOString().slice(0, 10))}
          </div>
          <h3>{record.title}</h3>
          {record.note && <p>{record.note}</p>}
        </div>
      </div>
      {!draft.repeat && (
        <div className="intent" role="group" aria-label="What to save">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={!visit}
            onClick={() => edit({ visit: false })}
          >
            {copy.quick}
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={visit}
            onClick={() => edit({ visit: true })}
          >
            {copy.add}
          </button>
        </div>
      )}
      {visit && (
        <div className="when">
          <label htmlFor={dateId}>
            <CalendarBlank size={19} aria-hidden="true" />
            Date
          </label>
          <input
            id={dateId}
            type="date"
            disabled={disabled}
            required
            max={today()}
            value={draft.happenedOn}
            onChange={(event) => edit({ happenedOn: event.target.value })}
          />
        </div>
      )}
      <div className="response">
        <p>
          {label} <span>optional</span>
        </p>
        <CallChoices
          label={label}
          value={visit ? reaction : draft.decision}
          disabled={disabled}
          onChange={(value) => edit(visit ? { reaction: value, useAsOverall: false } : { decision: value })}
        />
      </div>
      {visit && reaction && (
        <label className="also">
          <input
            type="checkbox"
            checked={useAsOverall}
            disabled={disabled}
            onChange={(event) => edit({ useAsOverall: event.target.checked })}
          />
          Also use as my overall call
        </label>
      )}
      {visit && (
        <div className="writing">
          <label htmlFor={noteId}>
            New note <span>optional</span>
          </label>
          <div className="attachment">
            <textarea
              id={noteId}
              rows={2}
              maxLength={4000}
              placeholder="What stood out?"
              value={draft.note}
              disabled={disabled}
              onChange={(event) => edit({ note: event.target.value })}
            />
            <input
              ref={input}
              type="file"
              hidden
              disabled={disabled}
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) edit({ photo: file });
                event.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={disabled}
              className={draft.photo ? 'camera withPhoto' : 'camera'}
              aria-label={draft.photo ? 'Remove entry photo' : 'Add entry photo'}
              onClick={() => (draft.photo ? edit({ photo: null }) : input.current?.click())}
            >
              {draft.photo ? (
                <PhotoPreview file={draft.photo} />
              ) : (
                <>
                  <Camera size={24} aria-hidden="true" />
                  Photo
                </>
              )}
            </button>
          </div>
        </div>
      )}
      {visit && detail && (
        <details className="entry-detail">
          <summary>
            {detail.label} <span>optional</span>
          </summary>
          <input
            aria-label={detail.label}
            disabled={disabled}
            maxLength={detail.field === 'order' ? 500 : 120}
            value={draft.detail?.value ?? ''}
            onChange={(e) => edit({ detail: { field: detail.field, value: e.target.value } })}
          />
        </details>
      )}
      <p className="keep-plan">
        {visit
          ? filed
            ? 'Your original note stays on the saved item.'
            : 'The original stays in Unfiled. You can file everything together later.'
          : 'Your note stays. No dated entry will be added.'}
      </p>
    </section>
  );
}
