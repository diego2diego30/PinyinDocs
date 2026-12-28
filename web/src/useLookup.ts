import { useEffect, useRef, useState } from 'react';
import type { EditorSelection } from './components/Editor';
import { loadAnalyzer, type Analyzer, type Lookup } from './dictionary/load';
import type { Language } from './language';

const NOTHING = { analysis: null as Lookup | null, hasSelection: false };

/** Loads the dictionary and turns the highlighted text into the information the sidebar shows. */
export function useLookup(language: Language) {
  const [selection, setSelection] = useState<EditorSelection | null>(null);
  const [loaded, setLoaded] = useState<{ language: Language; run?: Analyzer; error?: string }>({ language });
  // A dictionary of another language must not answer.
  const analyzer = loaded.language === language ? (loaded.run ?? null) : null;
  const error = loaded.language === language ? loaded.error : undefined;
  // The last answer stays on the screen until the next one is ready, so the sidebar does not flicker.
  const [shown, setShown] = useState(NOTHING);
  const wanted = useRef<EditorSelection | null>(null);
  const busy = useRef(false);

  const fail = (e: unknown) => setLoaded({ language, error: e instanceof Error ? e.message : String(e) });

  useEffect(() => {
    let cancelled = false;
    setShown(NOTHING);
    loadAnalyzer(language).then(
      (run) => !cancelled && setLoaded({ language, run }),
      (e) => !cancelled && fail(e),
    );
    return () => {
      cancelled = true;
    };
  }, [language]);

  useEffect(() => {
    wanted.current = selection;
    if (!selection) setShown(NOTHING);
    if (!analyzer || !selection || busy.current) return;
    // A drag changes the highlight many times. Ask for one at a time, and skip the ones that are already old.
    busy.current = true;
    (async () => {
      let next: EditorSelection | null;
      while ((next = wanted.current)) {
        const analysis = await analyzer(next.paragraph, next.start, next.end);
        if (wanted.current !== next) continue;
        setShown({ analysis, hasSelection: true });
        break;
      }
    })()
      .catch(fail)
      .finally(() => (busy.current = false));
  }, [analyzer, selection]);

  return {
    setSelection,
    sidebarProps: {
      ...shown,
      dictionary: error ? ('error' as const) : analyzer ? ('ready' as const) : ('loading' as const),
      dictionaryError: error,
      language,
    },
  };
}
