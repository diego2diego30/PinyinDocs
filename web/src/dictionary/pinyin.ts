export type Tone = 1 | 2 | 3 | 4 | 5;

const MARKS: Record<string, string[]> = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

const SYLLABLE = /^([a-zü]+?)([1-5])?$/i;

export function toneOf(numbered: string): Tone {
  const n = Number(numbered.at(-1));
  return n >= 1 && n <= 4 ? (n as Tone) : 5;
}

/** Converts one CC-CEDICT syllable such as "lu:4" or "Shi2" to "lǜ" / "Shí". */
export function syllableToMarked(numbered: string): string {
  const normalized = numbered.replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
  const match = SYLLABLE.exec(normalized);
  if (!match) return normalized;
  const [, letters, toneDigit] = match;
  const tone = Number(toneDigit ?? 5);
  if (tone === 5) return letters;

  const lower = letters.toLowerCase();
  let index = lower.search(/[ae]/);
  if (index === -1) index = lower.indexOf('ou');
  if (index === -1) {
    for (let i = lower.length - 1; i >= 0; i--) {
      if (lower[i] in MARKS) {
        index = i;
        break;
      }
    }
  }
  if (index === -1) return letters;

  const vowel = lower[index];
  let marked = MARKS[vowel][tone - 1];
  if (letters[index] !== vowel) marked = marked.toUpperCase();
  return letters.slice(0, index) + marked + letters.slice(index + 1);
}

/** Converts CC-CEDICT pinyin such as "xue2 sheng5" to "xué sheng". */
export function numberedToMarked(numbered: string): string {
  return numbered.split(' ').map(syllableToMarked).join(' ');
}

/** Makes a CC-CEDICT definition readable: "CL:家[jia1]" becomes "measure word: 家[jiā]". */
export function formatDefinition(definition: string): string {
  return definition
    .replace(/^CL:/, 'measure word: ')
    .replace(/\[([a-zA-Z0-9: ,·]+)\]/g, (_, p: string) => `[${numberedToMarked(p)}]`);
}

/** Lower-case, "v" for ü, neutral tone as 5. Used to compare readings from different sources. */
export function normalizeNumbered(numbered: string): string {
  return numbered
    .toLowerCase()
    .replace(/u:|ü/g, 'v')
    .split(' ')
    .map((s) => (/[1-5]$/.test(s) ? s : /0$/.test(s) ? s.slice(0, -1) + '5' : s + '5'))
    .join(' ');
}

export const TONE_NAMES: Record<Tone, string> = {
  1: '1st tone',
  2: '2nd tone',
  3: '3rd tone',
  4: '4th tone',
  5: 'neutral tone',
};
