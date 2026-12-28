import { useState } from 'react';
import type { FoundWord, WordEntry, WordsAnalysis } from '../dictionary/words';
import type { WordLanguage } from '../language';

const GENDERS: Record<string, string> = {
  m: 'masculine',
  f: 'feminine',
  mf: 'masculine or feminine',
  fm: 'feminine or masculine',
};

function Entry({ entry, written, language }: { entry: WordEntry; written: string; language: WordLanguage }) {
  const isBase = entry.word.toLocaleLowerCase(language) !== written.toLocaleLowerCase(language).replace(/’/g, "'");
  const isNoun = entry.senses.some((s) => s.part === 'noun');
  return (
    <div className="entry">
      {isBase && (
        <p className="base">
          <span className="muted">Base form: </span>
          <strong lang={language}>{entry.word}</strong> {entry.ipa && <span className="ipa">{entry.ipa}</span>}
        </p>
      )}
      {isNoun && GENDERS[entry.gender] && <p className="muted small">Gender: {GENDERS[entry.gender]}</p>}
      <ol>
        {entry.senses.slice(0, 6).map((s, i) => (
          <li key={i}>
            <span className="muted">{s.part}</span> {s.meaning}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Word({ word, large, language }: { word: FoundWord; large?: boolean; language: WordLanguage }) {
  const written = word.text.toLocaleLowerCase(language).replace(/’/g, "'");
  const own = word.entries.find((e) => e.word.toLocaleLowerCase(language) === written);
  return (
    <section className="word">
      <div className={large ? 'headword large' : 'headword'} lang={language}>
        {word.text}
      </div>
      {own?.ipa && <span className="ipa">{own.ipa}</span>}
      {!word.entries.length && <p className="muted">This word is not in the dictionary.</p>}
      {word.entries.map((entry) => (
        <Entry key={entry.word} entry={entry} written={word.text} language={language} />
      ))}
    </section>
  );
}

const WORDS_AT_ONCE = 30;

export function WordsResult({ analysis }: { analysis: WordsAnalysis }) {
  const [limit, setLimit] = useState(WORDS_AT_ONCE);
  const { words, expression, text, language } = analysis;
  if (words.length === 1) return <Word word={words[0]} large language={language} />;
  const more = Math.min(WORDS_AT_ONCE, words.length - limit);
  return (
    <>
      <div className={text.length > 24 ? 'headword' : 'headword large'} lang={language}>
        {text}
      </div>
      {expression && <Entry entry={expression} written={expression.word} language={language} />}
      <p className="muted">Words in this highlight:</p>
      {words.slice(0, limit).map((w, i) => (
        <Word key={i} word={w} language={language} />
      ))}
      {more > 0 && (
        <p className="more">
          <button type="button" onClick={() => setLimit(limit + WORDS_AT_ONCE)}>
            Show {more} more {more === 1 ? 'word' : 'words'}
          </button>
          <span className="muted small">
            {limit} of {words.length}
          </span>
        </p>
      )}
    </>
  );
}
