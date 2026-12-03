import { X } from '@phosphor-icons/react';
import { useId, useRef, type ReactNode } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';

export function FilterSheet({
  title,
  children,
  onClear,
  onApply,
  onDismiss,
}: {
  title: string;
  children: ReactNode;
  onClear: () => void;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useModalDialog(dialog);

  return (
    <dialog
      className="filter-sheet"
      ref={dialog}
      aria-labelledby={titleId}
      onClose={() => {
        if (!dialog.current?.open) onDismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onApply();
        }}
      >
        <header className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button
            className="icon-button"
            type="button"
            aria-label="Close filters"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        {children}
        <footer>
          <button className="button button-outline" type="button" onClick={onClear}>
            Clear all
          </button>
          <button className="button button-accent" type="submit">
            Show results
          </button>
        </footer>
      </form>
    </dialog>
  );
}
