/** The language of a script. It decides the dictionary, the font and the words in the panel. */
export type Language = 'zh' | 'it' | 'fr';
/** The languages whose words stand between spaces. They share one lookup. */
export type WordLanguage = Exclude<Language, 'zh'>;

interface LanguageInfo {
  id: Language;
  /** Name in the language menu. */
  label: string;
  /** Name over the closed menu on a phone. */
  short: string;
  /** English name, for messages. */
  name: string;
  htmlLang: string;
}

export const LANGUAGES: LanguageInfo[] = [
  { id: 'zh', label: '中文', short: '中', name: 'Chinese', htmlLang: 'zh-Hans' },
  { id: 'it', label: 'Italiano', short: 'IT', name: 'Italian', htmlLang: 'it' },
  { id: 'fr', label: 'Français', short: 'FR', name: 'French', htmlLang: 'fr' },
];

export const languageInfo = (language: Language) => LANGUAGES.find((l) => l.id === language)!;
export const htmlLang = (language: Language) => languageInfo(language).htmlLang;

const COMMON_WORDS = {
  it: /(?<!\p{L})(il|gli|è|sono|che|non|una|della|per|ciao|mi)(?!\p{L})/giu,
  fr: /(?<!\p{L})(le|les|est|et|je|une|des|pas|vous|bonjour|c['’]est)(?!\p{L})/giu,
};

/**
 * A shared script does not carry its language, so guess it from the text. The reader can change it.
 */
export function guessLanguage(content: unknown): Language {
  const text = JSON.stringify(content);
  if (/\p{Script=Han}/u.test(text)) return 'zh';
  return (text.match(COMMON_WORDS.fr)?.length ?? 0) > (text.match(COMMON_WORDS.it)?.length ?? 0) ? 'fr' : 'it';
}
