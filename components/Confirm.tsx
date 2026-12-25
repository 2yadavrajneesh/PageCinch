import { useEffect, useRef } from "react";

export type Question = { title: string; text: string; action: string; run: () => void };

/** A native modal dialog: Esc, Cancel and clicking outside all close it without doing anything. */
export function Confirm({ question, onClose }: { question: Question | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (question) dialog.current?.showModal();
  }, [question]);

  if (!question) return null;
  return (
    <dialog ref={dialog} className="confirm" aria-labelledby="confirm-title" aria-describedby="confirm-text"
      onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div>
        <h2 id="confirm-title">{question.title}</h2>
        <p id="confirm-text">{question.text}</p>
        <p className="confirm-actions">
          <button className="btn" autoFocus onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="btn danger" onClick={() => { question.run(); dialog.current?.close(); }}>{question.action}</button>
        </p>
      </div>
    </dialog>
  );
}
