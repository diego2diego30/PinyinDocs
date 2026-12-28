import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { guessLanguage, type WordLanguage } from '../language';
import { analyzeWords, WordDictionary } from './words';

const dictionaries = {} as Record<WordLanguage, WordDictionary>;
beforeAll(() => {
  for (const [language, file] of [['it', 'italian.txt'], ['fr', 'french.txt']] as const) {
    const text = readFileSync(new URL(`../../public/dict/${file}`, import.meta.url), 'utf8');
    dictionaries[language] = new WordDictionary(text, language);
  }
});

/** Analyzes the part of the text that `part` covers. */
const look = (language: WordLanguage, text: string, part = text) =>
  analyzeWords(dictionaries[language], text, text.indexOf(part), text.indexOf(part) + part.length);
/** For each highlighted word, the words whose entries show. */
const entries = (language: WordLanguage, text: string, part?: string) =>
  look(language, text, part)!.words.map((w) => w.entries.map((e) => e.word));
const written = (language: WordLanguage, text: string) => look(language, text)!.words.map((w) => w.text);

describe('Italian lookup', () => {
  it('gives the meaning, pronunciation and gender of a word', () => {
    const [entry] = look('it', 'La mia casa', 'casa')!.words[0].entries;
    expect(entry).toMatchObject({ word: 'casa', ipa: '/ˈka.sa/', gender: 'f' });
    expect(entry.senses[0]).toEqual({ part: 'noun', meaning: 'house' });
  });

  it('gives the base word of a verb form', () => {
    expect(entries('it', 'vado')).toEqual([['andare']]);
  });

  it('gives the word itself first, then each base word', () => {
    expect(entries('it', 'porta')).toEqual([['porta', 'portare', 'porto']]);
    expect(entries('it', 'sono')[0].slice(0, 2)).toEqual(['sono', 'essere']);
  });

  it('takes the whole word when a part of it is highlighted', () => {
    expect(look('it', 'andiamo a casa', 'ndia')!.text).toBe('andiamo');
  });

  it('separates a word from the article with an apostrophe', () => {
    expect(entries('it', 'l’amico').map((w) => w[0])).toEqual(["l'", 'amico']);
    expect(look('it', "l'amico", 'mico')!.text).toBe('amico');
  });

  it('ignores a capital letter and a closing quotation mark', () => {
    expect(entries('it', "'Ciao'", 'Ciao')).toEqual([['ciao']]);
  });

  it('knows an expression of two words', () => {
    expect(look('it', 'per favore')!.expression?.word).toBe('per favore');
    expect(look('it', 'la casa')!.expression).toBeNull();
  });

  it('says when a word is unknown, and nothing when there is no word', () => {
    expect(entries('it', 'qwzzx')).toEqual([[]]);
    expect(look('it', '123 !')).toBeNull();
  });
});

describe('French lookup', () => {
  it('gives the meaning, pronunciation and gender of a word', () => {
    const [entry] = look('fr', 'La maison', 'maison')!.words[0].entries;
    expect(entry).toMatchObject({ word: 'maison', ipa: '/mɛ.zɔ̃/', gender: 'f' });
    expect(entry.senses[0]).toEqual({ part: 'noun', meaning: 'house' });
  });

  it('gives the base words of a form', () => {
    expect(entries('fr', 'allons')).toEqual([['aller']]);
    expect(entries('fr', 'été')[0]).toEqual(['été', 'être', 'aller']);
  });

  it('keeps one word with an apostrophe or a hyphen together', () => {
    expect(written('fr', 'aujourd’hui')).toEqual(['aujourd’hui']);
    expect(written('fr', 'peut-être')).toEqual(['peut-être']);
  });

  it('separates words that only stand together', () => {
    expect(written('fr', "l'homme")).toEqual(["l'", 'homme']);
    expect(written('fr', 'dis-moi')).toEqual(['dis', 'moi']);
    expect(written('fr', 'a-t-il')).toEqual(['a', 'il']);
  });

  it('knows an expression of more words', () => {
    expect(look('fr', "s'il vous plaît")!.expression?.word).toBe("s'il vous plaît");
  });
});

it('guesses the language of a shared script from its text', () => {
  expect(guessLanguage({ text: '他去银行了' })).toBe('zh');
  expect(guessLanguage({ text: 'Ciao, sono a casa con una amica.' })).toBe('it');
  expect(guessLanguage({ text: "Bonjour, je suis là et c'est une surprise." })).toBe('fr');
});
