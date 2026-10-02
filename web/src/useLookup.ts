import { useEffect, useMemo, useState } from 'react';
import type { EditorSelection } from './components/Editor';
import { loadAnalyzer, type Analyzer } from './dictionary/load';

/** Loads the dictionary and turns the highlighted text into the information the sidebar shows. */
export function useLookup() {
  const [selection, setSelection] = useState<EditorSelection | null>(null);
  const [analyzer, setAnalyzer] = useState<Analyzer | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    // The analyzer is a function, so it must be wrapped or React would call it as a state updater.
    loadAnalyzer().then(
      (fn) => !cancelled && setAnalyzer(() => fn),
      (e) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const analysis = useMemo(
    () => (analyzer && selection ? analyzer(selection.paragraph, selection.start, selection.end) : null),
    [analyzer, selection],
  );

  return {
    setSelection,
    sidebarProps: {
      analysis,
      hasSelection: selection !== null,
      dictionary: error ? ('error' as const) : analyzer ? ('ready' as const) : ('loading' as const),
      dictionaryError: error,
    },
  };
}
