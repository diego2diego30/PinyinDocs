import type { JSONContent } from '@tiptap/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Editor, type EditorSelection } from './components/Editor';
import { Sidebar } from './components/Sidebar';
import { loadAnalyzer, type Analyzer } from './dictionary/load';
import { DocumentStore, type StoredDocument } from './storage/documents';

type SaveState = 'saved' | 'saving' | 'error';
type Pending = { id: string; title?: string; content?: JSONContent };

const SAVE_DELAY_MS = 500;

export default function App() {
  const [store, setStore] = useState<DocumentStore | null>(null);
  const [docs, setDocs] = useState<Array<Pick<StoredDocument, 'id' | 'title'>>>([]);
  const [current, setCurrent] = useState<StoredDocument | null>(null);
  const [selection, setSelection] = useState<EditorSelection | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [analyzer, setAnalyzer] = useState<Analyzer | null>(null);
  const [dictError, setDictError] = useState<string>();
  const [fatal, setFatal] = useState<string>();

  const pending = useRef<Pending | null>(null);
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
    // The analyzer is a function, so it must be wrapped or React would call it as a state updater.
    loadAnalyzer().then(
      (fn) => setAnalyzer(() => fn),
      (e) => setDictError(e instanceof Error ? e.message : String(e)),
    );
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
      await store.update(job.id, { title: job.title, content: job.content });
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
    const doc = await store.create();
    setDocs((d) => [{ id: doc.id, title: doc.title }, ...d]);
    setSelection(null);
    setCurrent(doc);
  }, [store, flush]);

  const rename = (title: string) => {
    if (!current) return;
    setCurrent({ ...current, title });
    setDocs((d) => d.map((x) => (x.id === current.id ? { ...x, title } : x)));
    schedule(current.id, { title });
  };

  const analysis = useMemo(
    () => (analyzer && selection ? analyzer(selection.paragraph, selection.start, selection.end) : null),
    [analyzer, selection],
  );

  if (fatal) return <p className="error page-error">{fatal}</p>;
  if (!current) return <p className="muted page-error">Loading…</p>;

  return (
    <div className="app">
      <header className="topbar">
        <h1>PinyinDocs</h1>
        <select aria-label="Choose script" value={current.id} onChange={(e) => void open(e.target.value)}>
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title || 'Untitled script'}
            </option>
          ))}
        </select>
        <button onClick={() => void create()}>New script</button>
        <span className={`save save-${saveState}`} role="status">
          {{ saved: 'Saved on this device', saving: 'Saving…', error: 'Could not save' }[saveState]}
        </span>
      </header>
      <main className="workspace">
        <section className="page">
          <input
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
        <Sidebar
          analysis={analysis}
          hasSelection={selection !== null}
          dictionary={dictError ? 'error' : analyzer ? 'ready' : 'loading'}
          dictionaryError={dictError}
        />
      </main>
    </div>
  );
}
