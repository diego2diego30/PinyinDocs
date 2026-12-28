import type { Analysis } from './analyze';
import type { Answer, Tasks } from './worker';

export type Analyzer = (paragraph: string, start: number, end: number) => Promise<Analysis | null>;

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

let pending: Promise<Analyzer> | null = null;

/** Gets and indexes CC-CEDICT once. */
export function loadAnalyzer(): Promise<Analyzer> {
  const path = `${import.meta.env.BASE_URL}dict/cedict.txt?v=${__DICTIONARY_VERSION__}`;
  pending ??= ask('load', { url: new URL(path, document.baseURI).href }).then(
    () => (paragraph, start, end) => ask('analyze', { paragraph, start, end }),
  );
  pending.catch(() => (pending = null));
  return pending;
}

/** The pinyin of whole sentences, without punctuation. */
export const pinyinOf = (texts: string[]) => ask('pinyin', { texts });
