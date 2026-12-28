import type { WordLanguage } from '../language';

export interface WordEntry {
  word: string;
  /** Pronunciation with the stressed syllable, for example "/ˈka.sa/". Empty if the data has none. */
  ipa: string;
  /** "m", "f", "mf" or "fm". Empty for words that are not nouns. */
  gender: string;
  senses: Array<{ part: string; meaning: string }>;
}

export interface FoundWord {
  /** The word as written in the script. */
  text: string;
  /** The entry of the word itself first, then the entries of its base words. */
  entries: WordEntry[];
}

export interface WordsAnalysis {
  kind: 'words';
  language: WordLanguage;
  text: string;
  /** An expression of more words that the dictionary has as one, such as "per favore". */
  expression: WordEntry | null;
  words: FoundWord[];
}

export class WordDictionary {
  private words = new Map<string, string>();
  private bases = new Map<string, string>();

  constructor(
    tsv: string,
    readonly language: WordLanguage,
  ) {
    for (const line of tsv.split('\n')) {
      const [kind, key, value] = line.split('\t', 3);
      if (kind === 'W') this.words.set(key, line);
      else if (kind === 'M') this.bases.set(key, value);
      else if (kind === 'F') for (const form of value.split('|')) this.bases.set(form, key);
    }
  }

  entry(word: string): WordEntry | null {
    const line = this.words.get(word);
    if (!line) return null;
    const [, , ipa, gender, meanings] = line.split('\t');
    const senses = meanings.split('\u001f').map((sense) => {
      const colon = sense.indexOf(': ');
      return { part: sense.slice(0, colon), meaning: sense.slice(colon + 2) };
    });
    // "The letter e" does not help a reader who looks up the verb "è".
    const useful = senses.filter((s) => s.part !== 'character');
    return { word, ipa, gender, senses: useful.length ? useful : senses };
  }

  /** The key of a written word in the dictionary, or undefined. This reads no entry, so it is fast. */
  private find(text: string): string | undefined {
    const written = text.normalize('NFC').replace(/’/g, "'");
    const lower = written.toLocaleLowerCase(this.language);
    // An apostrophe at the end can also be the end of a quotation.
    return [lower, written, lower.replace(/'$/, '')].find((k) => this.words.has(k) || this.bases.has(k));
  }

  knows(text: string): boolean {
    return this.find(text) !== undefined;
  }

  lookup(text: string): WordEntry[] {
    const key = this.find(text);
    if (!key) return [];
    const bases = this.bases.get(key)?.split('|') ?? [];
    return [key, ...bases.filter((b) => b !== key).slice(0, 3)].flatMap((w) => this.entry(w) ?? []);
  }
}

/** Letters, with the apostrophes and hyphens inside them: "aujourd'hui", "peut-être". */
const CHUNK = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*['’]?/gu;
/** A part of a chunk ends after an apostrophe or before a hyphen: "l'" and "amico", "dis" and "moi". */
const PART = /[\p{L}\p{M}]+['’]?/gu;

/** A chunk that the dictionary has is one word. Other chunks are more words. */
function wordsIn(dict: WordDictionary, paragraph: string, start: number, end: number) {
  const touched = (text: string, index: number) => index + text.length > start && index < end;
  return [...paragraph.matchAll(CHUNK)]
    .filter((chunk) => touched(chunk[0], chunk.index))
    .flatMap((chunk) => {
      if (dict.knows(chunk[0])) return [{ text: chunk[0], index: chunk.index }];
      return (
        [...chunk[0].matchAll(PART)]
          // French puts a "t" between a verb and its pronoun, as in "a-t-il". It is not a word.
          .filter((part) => !(dict.language === 'fr' && part[0] === 't' && chunk[0].includes('-t-')))
          .map((part) => ({ text: part[0], index: chunk.index + part.index }))
          .filter((part) => touched(part.text, part.index))
      );
    });
}

/**
 * Describes the words that the highlighted range [start, end) touches. A part of a word counts as the
 * whole word. Returns null when the range holds no word.
 */
export function analyzeWords(
  dict: WordDictionary,
  paragraph: string,
  start: number,
  end: number,
): WordsAnalysis | null {
  const found = wordsIn(dict, paragraph, start, end);
  if (!found.length) return null;
  const last = found.at(-1)!;
  const text = paragraph.slice(found[0].index, last.index + last.text.length);
  const expression = found.length > 1 ? (dict.lookup(text).find((e) => e.word.includes(' ')) ?? null) : null;
  const words = found.map((w) => ({ text: w.text, entries: dict.lookup(w.text) }));
  return { kind: 'words', language: dict.language, text, expression, words };
}
