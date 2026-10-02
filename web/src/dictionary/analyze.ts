import { pinyin } from 'pinyin-pro';
import { Dictionary, groupByReading, type DictEntry } from './cedict';
import { normalizeNumbered, type Tone } from './pinyin';

export interface CharReading {
  char: string;
  /** Reading as spoken in this sentence, with tone changes (一, 不) applied. */
  spoken: string;
  spokenTone: Tone;
  /** Dictionary (citation) reading before tone changes. */
  citation: string;
  citationTone: Tone;
}

export interface WordInfo {
  text: string;
  readings: CharReading[];
  /** Dictionary entries, the ones that match the reading in context first. */
  entries: DictEntry[];
  /** Number of leading entries that match the reading in context. */
  matchingCount: number;
}

export interface CharacterReadings {
  char: string;
  groups: Array<{ pinyin: string; entries: DictEntry[] }>;
}

export type Analysis =
  | { kind: 'character'; text: string; focus: WordInfo; context: WordInfo | null; allReadings: CharacterReadings[] }
  | { kind: 'word'; text: string; focus: WordInfo; allReadings: CharacterReadings[] }
  | { kind: 'phrase'; text: string; words: WordInfo[] };

const HAN = /\p{Script=Han}/u;

interface Unit {
  char: string;
  start: number;
  end: number;
  reading: CharReading | null;
}

function toTone(n: number): Tone {
  return n >= 1 && n <= 4 ? (n as Tone) : 5;
}

function markedToNumbered(marked: string, tone: Tone): string {
  const bare = marked.normalize('NFD').replace(/[̀́̄̌]/g, '').normalize('NFC');
  return normalizeNumbered(bare.replace(/ü/g, 'v') + tone);
}

function readUnits(paragraph: string): Unit[] {
  const spoken = pinyin(paragraph, { type: 'all', toneSandhi: true });
  const citation = pinyin(paragraph, { type: 'all', toneSandhi: false });
  const units: Unit[] = [];
  let offset = 0;
  spoken.forEach((item, i) => {
    const start = offset;
    offset += item.origin.length;
    const cite = citation[i];
    units.push({
      char: item.origin,
      start,
      end: offset,
      reading:
        item.isZh && item.pinyin
          ? {
              char: item.origin,
              spoken: item.pinyin,
              spokenTone: toTone(item.num),
              citation: cite.pinyin,
              citationTone: toTone(cite.num),
            }
          : null,
    });
  });
  return units;
}

function buildWord(dict: Dictionary, text: string, readings: CharReading[]): WordInfo {
  const target = readings.map((r) => markedToNumbered(r.citation, r.citationTone)).join(' ');
  const toneless = (p: string) => p.replace(/[1-5]/g, '');
  const entries = dict.lookup(text);
  const exact = entries.filter((e) => normalizeNumbered(e.pinyin) === target);
  // Sources often disagree on neutral tones (学生 xue2 sheng5 vs xué shēng), so a toneless match also counts.
  const close = entries.filter((e) => !exact.includes(e) && toneless(normalizeNumbered(e.pinyin)) === toneless(target));
  const rest = entries.filter((e) => !exact.includes(e) && !close.includes(e));
  return { text, readings, entries: [...exact, ...close, ...rest], matchingCount: exact.length + close.length };
}

function allReadings(dict: Dictionary, text: string): CharacterReadings[] {
  const unique = [...new Set(Array.from(text).filter((c) => HAN.test(c)))];
  return unique.map((char) => ({ char, groups: groupByReading(dict.lookup(char)) }));
}

/**
 * Describes the highlighted range [start, end) of a paragraph (UTF-16 offsets).
 * Returns null when the range holds no Chinese characters.
 */
export function analyzeSelection(dict: Dictionary, paragraph: string, start: number, end: number): Analysis | null {
  const units = readUnits(paragraph);
  const selected = units.filter((u) => u.end > start && u.start < end);
  while (selected.length && !selected[0].reading) selected.shift();
  while (selected.length && !selected.at(-1)!.reading) selected.pop();
  if (!selected.length) return null;

  const text = selected.map((u) => u.char).join('');
  const from = selected[0].start;
  const to = selected.at(-1)!.end;
  const readingsIn = (a: number, b: number) =>
    units.filter((u) => u.start >= a && u.end <= b && u.reading).map((u) => u.reading!);

  if (selected.length === 1) {
    const focus = buildWord(dict, text, readingsIn(from, to));
    const span = dict.segment(paragraph).find(([s, e]) => s <= from && e >= to);
    const context =
      span && span[1] - span[0] > text.length
        ? buildWord(dict, paragraph.slice(span[0], span[1]), readingsIn(span[0], span[1]))
        : null;
    return { kind: 'character', text, focus, context, allReadings: allReadings(dict, text) };
  }

  if (dict.has(text)) {
    return { kind: 'word', text, focus: buildWord(dict, text, readingsIn(from, to)), allReadings: allReadings(dict, text) };
  }

  const words = dict
    .segment(text)
    .map(([s, e]) => ({ s: from + s, e: from + e }))
    .filter(({ s, e }) => readingsIn(s, e).length > 0)
    .map(({ s, e }) => buildWord(dict, paragraph.slice(s, e), readingsIn(s, e)));
  return { kind: 'phrase', text, words };
}
