import { normalizeNumbered } from './pinyin';

export interface DictEntry {
  traditional: string;
  simplified: string;
  /** CC-CEDICT numbered pinyin, for example "xue2 sheng5". */
  pinyin: string;
  definitions: string[];
}

const VARIANT_ONLY = /^(old |unofficial |archaic |erroneous |ancient )?variant of /;

function isVariantOnly(entry: DictEntry): boolean {
  return entry.definitions.every((d) => VARIANT_ONLY.test(d));
}

function isProperNoun(entry: DictEntry): boolean {
  return /^[A-Z]/.test(entry.pinyin);
}

export class Dictionary {
  private entries: DictEntry[] = [];
  private index = new Map<string, number[]>();
  readonly maxWordLength: number;

  constructor(tsv: string) {
    let maxLength = 1;
    for (const line of tsv.split('\n')) {
      const [traditional, simplified, pinyin, defs] = line.split('\t');
      if (!defs) continue;
      const id = this.entries.push({ traditional, simplified, pinyin, definitions: defs.split('/') }) - 1;
      this.add(simplified, id);
      if (traditional !== simplified) this.add(traditional, id);
      maxLength = Math.max(maxLength, simplified.length, traditional.length);
    }
    this.maxWordLength = maxLength;
  }

  private add(key: string, id: number) {
    const ids = this.index.get(key);
    if (ids) ids.push(id);
    else this.index.set(key, [id]);
  }

  has(word: string): boolean {
    return this.index.has(word);
  }

  /**
   * Entries for a word in either script. Entries whose other script maps to a different form
   * (for example 瞭 → 了) rank after exact ones, proper nouns after common words, and
   * "variant of" entries last.
   */
  lookup(word: string): DictEntry[] {
    const ids = this.index.get(word) ?? [];
    const rank = (e: DictEntry) =>
      (e.simplified === e.traditional ? 0 : 1) + (isProperNoun(e) ? 2 : 0) + (isVariantOnly(e) ? 4 : 0);
    return ids
      .map((id) => this.entries[id])
      .map((e, order) => ({ e, order, r: rank(e) }))
      .sort((a, b) => a.r - b.r || a.order - b.order)
      .map((x) => x.e);
  }

  /** Splits text into dictionary words by forward maximum matching. Returns UTF-16 [start, end) spans. */
  segment(text: string): Array<[number, number]> {
    const spans: Array<[number, number]> = [];
    let i = 0;
    while (i < text.length) {
      let end = i + (text.codePointAt(i)! > 0xffff ? 2 : 1);
      for (let len = Math.min(this.maxWordLength, text.length - i); len > end - i; len--) {
        if (this.index.has(text.slice(i, i + len))) {
          end = i + len;
          break;
        }
      }
      spans.push([i, end]);
      i = end;
    }
    return spans;
  }
}

/** Groups entries by reading so a character shows each pronunciation once. */
export function groupByReading(entries: DictEntry[]): Array<{ pinyin: string; entries: DictEntry[] }> {
  const groups = new Map<string, { pinyin: string; entries: DictEntry[] }>();
  for (const entry of entries) {
    const key = normalizeNumbered(entry.pinyin);
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { pinyin: entry.pinyin, entries: [entry] });
  }
  return [...groups.values()];
}
