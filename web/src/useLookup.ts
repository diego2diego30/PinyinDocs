import { useEffect, useRef, useState } from 'react';
import type { EditorSelection } from './components/Editor';
import type { Analysis } from './dictionary/analyze';
import { loadAnalyzer, type Analyzer } from './dictionary/load';

const NOTHING = { analysis: null as Analysis | null, hasSelection: false };

/** Loads the dictionary and turns the highlighted text into the information the sidebar shows. */
export function useLookup() {
  const [selection, setSelection] = useState<EditorSelection | null>(null);
  const [analyzer, setAnalyzer] = useState<Analyzer | null>(null);
  const [error, setError] = useState<string>();
  // The last answer stays on the screen until the next one is ready, so the sidebar does not flicker.
  const [shown, setShown] = useState(NOTHING);
  const wanted = useRef<EditorSelection | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const fail = (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e));
    // The analyzer is a function, so it must be wrapped or React would call it as a state updater.
    loadAnalyzer().then((fn) => !cancelled && setAnalyzer(() => fn), fail);
    return () => {
      cancelled = true;
    };
  }, []);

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
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => (busy.current = false));
  }, [analyzer, selection]);

  return {
    setSelection,
    sidebarProps: {
      ...shown,
      dictionary: error ? ('error' as const) : analyzer ? ('ready' as const) : ('loading' as const),
      dictionaryError: error,
    },
  };
}
