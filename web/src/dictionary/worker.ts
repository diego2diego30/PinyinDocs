import { pinyin } from 'pinyin-pro';
import { analyzeSelection, type Analysis } from './analyze';
import { Dictionary } from './cedict';
import { dictionaryText } from './download';

/** What the page can ask for, and what it gets back. */
export interface Tasks {
  load: { ask: { url: string }; answer: null };
  analyze: { ask: { paragraph: string; start: number; end: number }; answer: Analysis | null };
  pinyin: { ask: { texts: string[] }; answer: string[] };
}
export type Ask = { [K in keyof Tasks]: { id: number; task: K } & Tasks[K]['ask'] }[keyof Tasks];
export type Answer = { id: number; value: unknown } | { id: number; error: string };

let dictionary: Dictionary | undefined;

async function run(ask: Ask): Promise<Tasks[keyof Tasks]['answer']> {
  switch (ask.task) {
    case 'load':
      dictionary ??= new Dictionary(await dictionaryText(ask.url));
      return null;
    case 'analyze':
      if (!dictionary) throw new Error('The dictionary is not ready.');
      return analyzeSelection(dictionary, ask.paragraph, ask.start, ask.end);
    case 'pinyin':
      return ask.texts.map((text) => pinyin(text, { nonZh: 'removed' }));
  }
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  run(data).then(
    (value) => self.postMessage({ id: data.id, value } satisfies Answer),
    (e) => self.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) } satisfies Answer),
  );
};
