import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { useConnection } from '../hooks/useConnection';
import { useSaveTried } from '../hooks/useSaveTried';
import type { InboxEntry } from '../shared/inbox';
import type { Item, ItemDecision } from '../shared/models';
import { CallChoices } from './PersonalCall';

type Target =
  | { kind: 'item'; id: string; title: string; initial?: Item }
  | { kind: 'inbox'; id: string; title: string; initial?: InboxEntry };

export function TryReview({ target, disabled = false }: { target: Target; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const online = useConnection();
  const source = useQuery({
    queryKey: ['try-review', target.kind, target.id],
    queryFn: async () =>
      target.kind === 'item' ? (await api.item(target.id)).item : (await api.inboxEntry(target.id)).entry,
    enabled: open && !target.initial,
  });
  const record = target.initial ?? source.data;
  const save = useSaveTried();
  function submit(decision?: ItemDecision) {
    const selected =
      target.kind === 'item'
        ? { kind: 'item' as const, id: target.id }
        : { kind: 'inbox' as const, entry: record as InboxEntry };
    save.mutate({ ...selected, decision }, { onSuccess: () => setOpen(false) });
  }
  if (!open)
    return (
      <div className="try-review">
        <span className="try-review-status">Want to try</span>
        <button
          className="button button-outline"
          type="button"
          disabled={disabled || !online}
          onClick={() => {
            save.reset();
            setOpen(true);
          }}
        >
          I tried it
        </button>
      </div>
    );
  return (
    <section className="try-review try-review-open" aria-label={`Review ${target.title}`}>
      <strong>How was it?</strong>
      <p>Mark it tried with or without a call.</p>
      {record ? (
        <CallChoices
          label={`How was ${target.title}?`}
          value={save.isPending ? (save.variables?.decision ?? null) : null}
          disabled={disabled || !online || save.isPending}
          onChange={(decision) => {
            if (decision) submit(decision);
          }}
        />
      ) : source.isError ? (
        <p role="alert">
          Saved details couldn’t load.{' '}
          <button type="button" onClick={() => void source.refetch()}>
            Try again
          </button>
        </p>
      ) : (
        <p role="status">Opening saved details…</p>
      )}
      {save.isPending && <p role="status">Marking as tried…</p>}
      {save.isError && (
        <p role="alert" className="form-error">
          {save.error.message} Try the same action again.
        </p>
      )}
      {record && (
        <button type="button" disabled={disabled || !online || save.isPending} onClick={() => submit()}>
          Mark as tried
        </button>
      )}
      <button type="button" disabled={save.isPending} onClick={() => setOpen(false)}>
        Keep in Want to try
      </button>
    </section>
  );
}
