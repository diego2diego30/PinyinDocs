import type { JSONContent } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DeleteDialog } from './components/DeleteDialog';
import { Editor } from './components/Editor';
import { Menu } from './components/Menu';
import { ShareDialog } from './components/ShareDialog';
import { Shell } from './components/Shell';
import { Sidebar } from './components/Sidebar';
import { deleteShare, ShareError } from './shares/api';
import { DocumentStore, type ShareInfo, type StoredDocument } from './storage/documents';
import { HAS_SERVER } from './hasServer';
import { htmlLang, LANGUAGES, type Language } from './language';
import { useLookup } from './useLookup';

type SaveState = 'saved' | 'saving' | 'error';
type Pending = { id: string; title?: string; content?: JSONContent; language?: Language };

const SAVE_DELAY_MS = 500;

export default function App() {
  const [store, setStore] = useState<DocumentStore | null>(null);
  const [docs, setDocs] = useState<Array<Pick<StoredDocument, 'id' | 'title'>>>([]);
  const [current, setCurrent] = useState<StoredDocument | null>(null);
  const language = current?.language ?? 'zh';
  const { setSelection, sidebarProps } = useLookup(language);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [fatal, setFatal] = useState<string>();

  const pending = useRef<Pending | null>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const opened = await DocumentStore.open();
      let list = await opened.list();
      if (!list.length) list = [await opened.create('Lesson 1 script')];
      if (cancelled) return;
      setStore(opened);
      setDocs(list.map(({ id, title }) => ({ id, title })));
      setCurrent(list[0]);
    })().catch((e) => setFatal(`Local storage is not available: ${e instanceof Error ? e.message : e}`));
    return () => {
      cancelled = true;
    };
  }, []);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const job = pending.current;
    if (!job || !store) return;
    pending.current = null;
    try {
      await store.update(job.id, { title: job.title, content: job.content, language: job.language });
      setSaveState(pending.current ? 'saving' : 'saved');
    } catch {
      setSaveState('error');
    }
  }, [store]);

  const schedule = useCallback(
    (id: string, changes: Omit<Pending, 'id'>) => {
      pending.current = { ...(pending.current?.id === id ? pending.current : {}), ...changes, id };
      setSaveState('saving');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && void flush();
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [flush]);

  const open = useCallback(
    async (id: string) => {
      if (!store) return;
      await flush();
      const doc = await store.get(id);
      if (!doc) return;
      setSelection(null);
      setCurrent(doc);
    },
    [store, flush],
  );

  const create = useCallback(async () => {
    if (!store) return;
    await flush();
    const doc = await store.create(undefined, undefined, language);
    setDocs((d) => [{ id: doc.id, title: doc.title }, ...d]);
    setSelection(null);
    setCurrent(doc);
  }, [store, flush, language]);

  const rename = (title: string) => {
    if (!current) return;
    setCurrent({ ...current, title });
    setDocs((d) => d.map((x) => (x.id === current.id ? { ...x, title } : x)));
    schedule(current.id, { title });
  };

  const changeLanguage = (next: Language) => {
    if (!current) return;
    setCurrent({ ...current, language: next });
    schedule(current.id, { language: next });
  };

  const remove = async () => {
    if (!store || !current) return;
    if (current.share) {
      // Only this device has the key that stops the link, so stop it before the key is gone.
      try {
        await deleteShare(current.share.token, current.share.manageKey);
      } catch (e) {
        const gone = e instanceof ShareError && (e.kind === 'not-found' || e.kind === 'forbidden');
        if (!gone) throw e;
      }
    }
    // A save that still waits must not run for a script that is gone.
    window.clearTimeout(timer.current);
    pending.current = null;
    await store.delete(current.id);
    let list = await store.list();
    if (!list.length) list = [await store.create(undefined, undefined, language)];
    setSaveState('saved');
    setSelection(null);
    setDocs(list.map(({ id, title }) => ({ id, title })));
    setCurrent(list[0]);
  };

  const onShareChange = (share: ShareInfo | null) =>
    setCurrent((doc) => {
      if (!doc) return doc;
      const { share: _old, ...rest } = doc;
      return share ? { ...rest, share } : rest;
    });

  if (fatal) return <p className="error page-error">{fatal}</p>;
  if (!current) return <Shell />;

  return (
    <div className="app">
      <header className="topbar editor-bar">
        <h1>PinyinDocs</h1>
        <select className="script-select" aria-label="Choose script" value={current.id} onChange={(e) => void open(e.target.value)}>
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title || 'Untitled script'}
            </option>
          ))}
        </select>
        {/* A phone shows the short name over the menu. The open menu has the full names. */}
        <span className="language" data-short={LANGUAGES.find((l) => l.id === language)!.short}>
          <select aria-label="Language" value={language} onChange={(e) => changeLanguage(e.target.value as Language)}>
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id} lang={l.htmlLang}>
                {l.label}
              </option>
            ))}
          </select>
        </span>
        <Menu>
          <button onClick={() => void create()}>New script</button>
          <button
            onClick={() => {
              titleField.current?.focus();
              titleField.current?.select();
            }}
          >
            Rename
          </button>
          {HAS_SERVER && <button onClick={() => setSharing(true)}>{current.share ? 'Shared' : 'Share'}</button>}
          <button className="danger" onClick={() => setDeleting(true)}>
            Delete
          </button>
        </Menu>
        <span className={`save save-${saveState}`} role="status">
          {{ saved: 'Saved on this device', saving: 'Saving…', error: 'Could not save' }[saveState]}
        </span>
      </header>
      <main className="workspace">
        <section className="page" lang={htmlLang(language)}>
          <input
            ref={titleField}
            className="title"
            aria-label="Script title"
            value={current.title}
            placeholder="Untitled script"
            onChange={(e) => rename(e.target.value)}
          />
          <Editor
            key={current.id}
            initial={current.content}
            onChange={(content) => schedule(current.id, { content })}
            onSelection={setSelection}
          />
        </section>
        <Sidebar {...sidebarProps} />
      </main>
      {deleting && (
        <DeleteDialog
          title={current.title}
          shared={!!current.share}
          onDelete={remove}
          onClose={() => setDeleting(false)}
        />
      )}
      {sharing && store && (
        <ShareDialog
          docId={current.id}
          store={store}
          flush={flush}
          onShareChange={onShareChange}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}
