import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, useEffect } from 'react';
import { X } from '@phosphor-icons/react';
import { api } from '../api';
import { formatDate, today } from '../format';
import type { InboxEntry, InboxVisit } from '../shared/inbox';
import { useModalDialog } from '../hooks/useModalDialog';
import { encodePhoto } from '../hooks/useSaveTried';
import { CallChoices } from './PersonalCall';

export function VisitReceipt({ trashed }: { trashed?: string }) {
  const client = useQueryClient();
  const undo = useMutation({
    mutationFn: async () => {
      if (trashed) await api.restoreTrash([{ kind: 'visit', id: trashed }]);
    },
    onSuccess: () => client.invalidateQueries(),
  });
  return (
    <>
      <div className="rv-status" role="status">
        {!trashed ? 'Visit updated.' : undo.isSuccess ? 'Visit restored.' : 'Visit moved to Trash.'}
        {trashed && !undo.isSuccess && (
          <button type="button" disabled={undo.isPending} onClick={() => undo.mutate()}>
            Undo
          </button>
        )}
      </div>
      {undo.isError && <p role="alert">{undo.error.message}</p>}
    </>
  );
}

export function InboxVisitEditor({
  entry,
  visit,
  revision,
  onSaved,
  onClose,
}: {
  entry: InboxEntry;
  visit: InboxVisit;
  revision: number;
  onSaved: (trashed?: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref);
  const client = useQueryClient();
  const [date, setDate] = useState(visit.happenedOn);
  const [note, setNote] = useState(visit.note);
  const [reaction, setReaction] = useState(visit.context.reaction);
  const [confirm, setConfirm] = useState(false);
  const [file, setFile] = useState<File | null>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const photo = file
    ? preview
    : file === undefined && visit.photo?.available
      ? '/api/inbox-visits/' + visit.id + '/photo?v=' + visit.photo.id
      : '';
  const save = useMutation({
    mutationKey: ['inbox'],
    mutationFn: async (trash: boolean) =>
      api.updateInboxVisit(
        entry.id,
        visit.id,
        trash
          ? { expectedRevision: revision, trash: true }
          : {
              expectedRevision: revision,
              happenedOn: date,
              note,
              reaction,
              photo: file ? await encodePhoto(file) : file,
            },
      ),
    onSuccess: ({ entry: updated }, trash) => {
      client.setQueryData(['inbox', 'record', entry.id], { entry: updated });
      client.setQueryData<{ entries: InboxEntry[] }>(
        ['inbox'],
        (data) => data && { entries: data.entries.map((row) => (row.id === entry.id ? updated : row)) },
      );
      void client.invalidateQueries();
      onSaved(trash ? visit.id : undefined);
    },
  });
  const close = () => {
    if (!save.isPending) {
      if (confirm) setConfirm(false);
      else onClose();
    }
  };
  return (
    <dialog
      className="rv-dialog"
      ref={ref}
      aria-label={confirm ? 'Move visit to Trash?' : 'Edit visit'}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form
        className="rv-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!save.isPending) save.mutate(confirm);
        }}
      >
        <header>
          <h2>{confirm ? 'Move visit to Trash?' : 'Edit visit'}</h2>
          <button type="button" aria-label="Close" onClick={close} disabled={save.isPending}>
            <X size={20} />
          </button>
        </header>
        <div className="rv-body">
          {confirm ? (
            <p>
              Only the {formatDate(visit.happenedOn)} visit to {entry.title} will move to Trash. You can
              restore it for 30 days.
            </p>
          ) : (
            <>
              <div className="rv-when">
                <strong>{entry.title}</strong>
                <input
                  aria-label="Visit date"
                  type="date"
                  disabled={save.isPending}
                  value={date}
                  required
                  max={today()}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <span className="rv-label">This visit</span>
              <CallChoices
                label="This visit"
                value={reaction}
                onChange={setReaction}
                disabled={save.isPending}
              />
              <label>
                <span className="rv-label">Private note</span>
                <textarea
                  disabled={save.isPending}
                  rows={3}
                  maxLength={4000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="rv-photo">
                {photo && <img src={photo} alt="Visit" />}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const next = e.target.files?.[0];
                    if (next) setFile(next);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="button button-outline"
                  disabled={save.isPending}
                  onClick={() => fileInput.current?.click()}
                >
                  {photo ? 'Replace photo' : 'Add photo'}
                </button>
                {photo && (
                  <button
                    type="button"
                    className="rv-remove"
                    disabled={save.isPending}
                    onClick={() => setFile(null)}
                  >
                    Remove
                  </button>
                )}
              </div>
              <p className="rv-hint">Your overall call and other visits stay the same.</p>
            </>
          )}
          {save.isError && (
            <p role="alert" className="form-error">
              {save.error.message}
            </p>
          )}
        </div>
        <footer>
          <button
            type="button"
            className={confirm ? 'button button-outline' : 'button rv-danger'}
            disabled={save.isPending}
            onClick={() => setConfirm(!confirm)}
          >
            {confirm ? 'Cancel' : 'Move to Trash'}
          </button>
          <button type="submit" disabled={save.isPending} className="button button-accent">
            {confirm ? 'Move to Trash' : 'Save changes'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
