import { useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { useConnection } from '../hooks/useConnection';
import { PlanReviewDialog } from './PlanReviewDialog';

export function TryReview({
  target,
  listName = '',
  disabled = false,
  reminder = false,
}: {
  target: { kind: 'item' | 'inbox'; id: string };
  listName?: string;
  disabled?: boolean;
  reminder?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const online = useConnection();
  return (
    <div className="try-review">
      {!reminder && <span className="try-review-status">Want to try</span>}
      <button
        className="button button-outline"
        type="button"
        disabled={disabled || !online}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        I tried it {reminder && <ArrowRight size={16} aria-hidden="true" />}
      </button>
      {open && (
        <PlanReviewDialog
          target={target}
          listName={listName}
          backLabel="Back without saving"
          onClose={() => setOpen(false)}
          onSaved={() => setOpen(false)}
        />
      )}
    </div>
  );
}
