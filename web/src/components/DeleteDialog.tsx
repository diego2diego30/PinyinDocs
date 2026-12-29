import { useEffect, useRef, useState } from 'react';

interface Props {
  title: string;
  /** The script has a link that other people can open. */
  shared: boolean;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

export function DeleteDialog({ title, shared, onDelete, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => dialog.current?.showModal(), []);

  const confirm = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onDelete();
      onClose();
    } catch (e) {
      setError(`The script was not deleted. ${e instanceof Error ? e.message : 'Try again.'}`);
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} className="share-dialog" aria-labelledby="delete-title" onClose={onClose}>
      <h2 id="delete-title">Delete “{title || 'Untitled script'}”?</h2>
      <p>This deletes the script from this device. You cannot undo this.</p>
      {shared && <p>Its shared link will also stop working for everyone.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-footer">
        <button disabled={busy} onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button className="danger" disabled={busy} onClick={() => void confirm()}>
          {busy ? 'Deleting…' : 'Delete script'}
        </button>
      </div>
    </dialog>
  );
}
