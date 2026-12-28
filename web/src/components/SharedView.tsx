import type { JSONContent } from '@tiptap/react';
import { useCallback, useEffect, useState } from 'react';
import { guessLanguage, htmlLang, LANGUAGES, type Language } from '../language';
import { getShare, ShareError } from '../shares/api';
import { DocumentStore } from '../storage/documents';
import { useLookup } from '../useLookup';
import { Editor } from './Editor';
import { Sidebar } from './Sidebar';

type State =
  | { status: 'loading' }
  | { status: 'ready'; title: string; content: JSONContent }
  | { status: 'error'; message: string; retry: boolean };

/** A script someone shared: read-only, with the same character lookup as the editor. */
export function SharedView({ token }: { token: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [copyError, setCopyError] = useState<string>();
  const [copying, setCopying] = useState(false);
  const [chosen, setChosen] = useState<Language>();
  const language = chosen ?? (state.status === 'ready' ? guessLanguage(state.content) : 'zh');
  const { setSelection, sidebarProps } = useLookup(language);

  const load = useCallback(() => {
    setState({ status: 'loading' });
    getShare(token).then(
      ({ title, content }) => setState({ status: 'ready', title, content }),
      (e) =>
        setState({
          status: 'error',
          message: e instanceof ShareError ? e.message : 'Something went wrong. Try again.',
          retry: !(e instanceof ShareError) || e.kind === 'offline' || e.kind === 'unreachable' || e.kind === 'other',
        }),
    );
  }, [token]);

  useEffect(load, [load]);

  useEffect(() => {
    // A shared link is private to the people who have it, so search engines should not list it.
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.append(robots);
    return () => robots.remove();
  }, []);

  useEffect(() => {
    document.title = state.status === 'ready' ? `${state.title || 'Shared script'} - PinyinDocs` : 'PinyinDocs';
  }, [state]);

  const copyToMine = async () => {
    if (state.status !== 'ready') return;
    setCopying(true);
    setCopyError(undefined);
    try {
      const store = await DocumentStore.open();
      await store.create(state.title || 'Shared script', state.content, language);
      store.close();
      window.location.assign('/');
    } catch {
      setCopyError('Could not save a copy on this device.');
      setCopying(false);
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <h1>
          <a href="/">PinyinDocs</a>
        </h1>
        {state.status === 'ready' && (
          <>
            <span className="muted">Shared script, read only</span>
            <select aria-label="Language" value={language} onChange={(e) => setChosen(e.target.value as Language)}>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id} lang={l.htmlLang}>
                  {l.label}
                </option>
              ))}
            </select>
            <button className="primary" disabled={copying} onClick={() => void copyToMine()}>
              {copying ? 'Copying…' : 'Copy to my scripts'}
            </button>
          </>
        )}
      </header>

      {copyError && (
        <p className="error page-notice" role="alert">
          {copyError}
        </p>
      )}

      {state.status === 'loading' && <p className="muted page-error">Loading shared script…</p>}

      {state.status === 'error' && (
        <div className="page-error">
          <p className="error" role="alert">
            {state.message}
          </p>
          {state.retry && <button onClick={load}>Try again</button>}{' '}
          <a href="/">Open PinyinDocs</a>
        </div>
      )}

      {state.status === 'ready' && (
        <main className="workspace">
          <section className="page" lang={htmlLang(language)}>
            <h2 className="title shared-title">{state.title || 'Untitled script'}</h2>
            <Editor editable={false} initial={state.content} onChange={() => undefined} onSelection={setSelection} />
          </section>
          <Sidebar {...sidebarProps} />
        </main>
      )}
    </div>
  );
}
