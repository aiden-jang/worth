import { callAsides } from '../shared/decisions';
import type { ItemDecision } from '../shared/models';
import { CallChoices } from './PersonalCall';

export function PlanReviewFields({
  title,
  context,
  note,
  decision,
  savedDecision,
  disabled,
  onChange,
}: {
  title: string;
  context: string;
  note: string;
  decision: ItemDecision | null;
  savedDecision: ItemDecision | null;
  disabled: boolean;
  onChange: (decision: ItemDecision | null) => void;
}) {
  return (
    <section className="quick-plan-review" aria-label={`Review ${title}`}>
      <div className="quick-plan-record">
        <h3>{title}</h3>
        <p>{context}</p>
        <p>Mark this saved item as tried.</p>
      </div>
      <div className="quick-entry-call">
        <p className="quick-entry-label">
          Your call <span className="optional">optional</span>
        </p>
        <CallChoices label="Your call" value={decision} disabled={disabled} onChange={onChange} />
        <p className="quick-entry-helper">
          {decision
            ? callAsides[decision]
            : savedDecision
              ? 'Your saved opinion will stay.'
              : 'No call selected.'}
        </p>
      </div>
      {note && (
        <div className="quick-plan-saved-note">
          <p>Saved note</p>
          <blockquote>{note}</blockquote>
        </div>
      )}
    </section>
  );
}
