import { useEffect, useRef, useState } from 'react';
import { createShare, deleteShare, ShareError, shareUrl, updateShare } from '../shares/api';
import type { DocumentStore, ShareInfo, StoredDocument } from '../storage/documents';

interface Props {
  docId: string;
  store: DocumentStore;
  /** Saves any typing that is still waiting to be saved. */
  flush: () => Promise<void>;
  onShareChange: (share: ShareInfo | null) => void;
  onClose: () => void;
}

export function ShareDialog({ docId, store, flush, onShareChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const linkField = useRef<HTMLInputElement>(null);
  const [doc, setDoc] = useState<StoredDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [lost, setLost] = useState(false);
  const [confirmingStop, setConfirmingStop] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    let cancelled = false;
    flush()
      .then(() => store.get(docId))
      .then((latest) => !cancelled && setDoc(latest ?? null))
      .catch(() => !cancelled && setError('Could not read the script from this device.'));
    return () => {
      cancelled = true;
    };
  }, [docId, store, flush]);

  const save = async (share: ShareInfo | null) => {
    setDoc(await store.update(docId, { share }));
    onShareChange(share);
  };

  /** Runs a sharing action and shows a message when it fails. */
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(e instanceof ShareError ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const publish = () =>
    run(async () => {
      await flush();
      const latest = await store.get(docId);
      if (!latest) throw new Error('The script no longer exists.');
      if (latest.share) {
        try {
          await updateShare(latest.share.token, latest.share.manageKey, latest.title, latest.content);
        } catch (e) {
          if (e instanceof ShareError && (e.kind === 'not-found' || e.kind === 'forbidden')) {
            setLost(true);
            return;
          }
          throw e;
        }
        setLost(false);
        await save({ ...latest.share, version: latest.updatedAt });
      } else {
        const created = await createShare(latest.title, latest.content);
        setLost(false);
        await save({ token: created.token, manageKey: created.manageKey, version: latest.updatedAt });
      }
    });

  const createNewLink = () =>
    run(async () => {
      await save(null);
      await publish();
    });

  const stop = () =>
    run(async () => {
      if (doc?.share) await deleteShare(doc.share.token, doc.share.manageKey);
      setConfirmingStop(false);
      setLost(false);
      await save(null);
    });

  const copy = async () => {
    if (!doc?.share) return;
    try {
      await navigator.clipboard.writeText(shareUrl(doc.share.token));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      linkField.current?.select();
      setError('Your browser did not allow copying. The link is selected. Press Ctrl+C or Cmd+C to copy it.');
    }
  };

  const share = doc?.share;
  const hasNewChanges = !!doc && !!share && doc.updatedAt > share.version;

  return (
    <dialog ref={dialog} className="share-dialog" aria-labelledby="share-title" onClose={onClose}>
      <h2 id="share-title">Share this script</h2>

      {!doc && !error && <p className="muted">Loading…</p>}

      {doc && !share && (
        <>
          <p>
            Make a link that lets anyone read this script and look up its characters. They cannot change your script.
          </p>
          <p className="muted small">
            Anyone who has the link can read the script. Do not share a script that has private information.
          </p>
          <button className="primary" disabled={busy} onClick={() => void publish()}>
            {busy ? 'Creating link…' : 'Create link'}
          </button>
        </>
      )}

      {doc && share && !lost && (
        <>
          <label htmlFor="share-link">Link</label>
          <div className="link-row">
            <input
              id="share-link"
              ref={linkField}
              readOnly
              value={shareUrl(share.token)}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</button>
          </div>
          <p className="muted small">Anyone who has this link can read the script. They cannot change it.</p>

          <p role="status">
            {hasNewChanges ? 'You have changes that are not shared yet.' : 'The shared copy is up to date.'}
          </p>
          <div className="actions">
            <button className={hasNewChanges ? 'primary' : undefined} disabled={busy || !hasNewChanges} onClick={() => void publish()}>
              {busy ? 'Working…' : 'Update shared copy'}
            </button>
            {!confirmingStop && (
              <button className="danger" disabled={busy} onClick={() => setConfirmingStop(true)}>
                Stop sharing
              </button>
            )}
          </div>

          {confirmingStop && (
            <div className="confirm" role="alertdialog" aria-label="Confirm stop sharing">
              <p>Stop sharing? The link will stop working for everyone.</p>
              <div className="actions">
                <button className="danger" disabled={busy} onClick={() => void stop()}>
                  Yes, stop sharing
                </button>
                <button disabled={busy} onClick={() => setConfirmingStop(false)}>
                  Keep sharing
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {doc && share && lost && (
        <>
          <p className="error">This link no longer works. It was stopped, or the server does not know it.</p>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={() => void createNewLink()}>
              Create a new link
            </button>
            <button disabled={busy} onClick={() => void run(() => save(null))}>
              Forget this link
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="dialog-footer">
        <button onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}
