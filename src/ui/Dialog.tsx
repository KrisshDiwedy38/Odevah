import { useEffect, useRef } from "react";

interface Props {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

// Asks before deleting something. <dialog> keeps focus inside, closes on Esc
// and gives focus back afterwards, all without extra code.
export function Dialog({ title, text, confirmLabel, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="dialog-title" className="heading dialog-title">
        {title}
      </h2>
      <p className="text">{text}</p>
      <div className="dialog-buttons">
        <button type="button" className="btn btn--delete" onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="btn-small btn-small--tall" autoFocus onClick={onCancel}>
          Keep it
        </button>
      </div>
    </dialog>
  );
}
