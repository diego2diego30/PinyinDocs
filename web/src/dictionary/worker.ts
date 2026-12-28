import { pinyin } from 'pinyin-pro';
import { analyzeSelection, type Analysis } from './analyze';
import { Dictionary } from './cedict';
import { dictionaryText } from './download';
import { analyzeWords, WordDictionary, type WordsAnalysis } from './words';
import type { Language } from '../language';

/** What the page can ask for, and what it gets back. */
export interface Tasks {
  load: { ask: { language: Language; url: string }; answer: null };
  analyze: {
    ask: { language: Language; paragraph: string; start: number; end: number };
    answer: Analysis | WordsAnalysis | null;
  };
  pinyin: { ask: { texts: string[] }; answer: string[] };
}
export type Ask = { [K in keyof Tasks]: { id: number; task: K } & Tasks[K]['ask'] }[keyof Tasks];
export type Answer = { id: number; value: unknown } | { id: number; error: string };

let dictionary: Dictionary | undefined;
const wordDictionaries: Partial<Record<Language, WordDictionary>> = {};

async function run(ask: Ask): Promise<Tasks[keyof Tasks]['answer']> {
  switch (ask.task) {
    case 'load':
      if (ask.language === 'zh') dictionary ??= new Dictionary(await dictionaryText(ask.url));
      else wordDictionaries[ask.language] ??= new WordDictionary(await dictionaryText(ask.url), ask.language);
      return null;
    case 'analyze':
      if (ask.language !== 'zh') {
        const words = wordDictionaries[ask.language];
        if (!words) throw new Error('The dictionary is not ready.');
        return analyzeWords(words, ask.paragraph, ask.start, ask.end);
      }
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
