import type { Language } from '../language';
import type { Analysis } from './analyze';
import type { WordsAnalysis } from './words';
import type { Answer, Tasks } from './worker';

export type Lookup = Analysis | WordsAnalysis;
export type Analyzer = (paragraph: string, start: number, end: number) => Promise<Lookup | null>;

// The dictionary and pinyin-pro are large. They work in a worker, so they never stop the page.
let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();

function start(): Worker {
  const started = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  started.onmessage = ({ data }: MessageEvent<Answer>) => {
    const task = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data) task?.reject(new Error(data.error));
    else task?.resolve(data.value);
  };
  started.onerror = () => {
    for (const task of waiting.values()) task.reject(new Error('The lookup program did not start.'));
    waiting.clear();
    started.terminate();
    worker = null;
  };
  return started;
}

function ask<K extends keyof Tasks>(task: K, details: Tasks[K]['ask']): Promise<Tasks[K]['answer']> {
  return new Promise((resolve, reject) => {
    const id = ++lastId;
    waiting.set(id, { resolve, reject });
    (worker ??= start()).postMessage({ id, task, ...details });
  });
}

const FILES: Record<Language, string> = { zh: 'cedict.txt', it: 'italian.txt', fr: 'french.txt' };
const pending = new Map<Language, Promise<Analyzer>>();

/** Gets and indexes the dictionary of a language once. */
export function loadAnalyzer(language: Language): Promise<Analyzer> {
  let loading = pending.get(language);
  if (!loading) {
    const path = `${import.meta.env.BASE_URL}dict/${FILES[language]}?v=${__DICTIONARY_VERSIONS__[language]}`;
    loading = ask('load', { language, url: new URL(path, document.baseURI).href }).then(
      () => (paragraph, start, end) => ask('analyze', { language, paragraph, start, end }),
    );
    pending.set(language, loading);
    loading.catch(() => pending.delete(language));
  }
  return loading;
}

/** The pinyin of whole sentences, without punctuation. */
export const pinyinOf = (texts: string[]) => ask('pinyin', { texts });
