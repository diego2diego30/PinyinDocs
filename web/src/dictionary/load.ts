import { analyzeSelection } from './analyze';
import { Dictionary } from './cedict';

export type Analyzer = (paragraph: string, start: number, end: number) => ReturnType<typeof analyzeSelection>;

let pending: Promise<Analyzer> | null = null;

/** Fetches and indexes CC-CEDICT once. The service worker serves the file when offline. */
export function loadAnalyzer(): Promise<Analyzer> {
  pending ??= (async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}dict/cedict.txt`);
    if (!response.ok) throw new Error(`Dictionary download failed (HTTP ${response.status})`);
    const dict = new Dictionary(await response.text());
    return (paragraph, start, end) => analyzeSelection(dict, paragraph, start, end);
  })();
  pending.catch(() => (pending = null));
  return pending;
}
