import { memo, useState } from 'react';
import type { CharacterReadings, CharReading, WordInfo } from '../dictionary/analyze';
import type { Lookup } from '../dictionary/load';
import { languageInfo, type Language } from '../language';
import { WordsResult } from './Words';
import { formatDefinition, numberedToMarked, toneOf, TONE_NAMES, type Tone } from '../dictionary/pinyin';
import { canHaveExamples } from '../examples/api';
import { HAS_SERVER } from '../hasServer';
import { ExampleSentences } from './ExampleSentences';
import { useCard } from './useCard';

interface Props {
  language: Language;
  analysis: Lookup | null;
  hasSelection: boolean;
  dictionary: 'loading' | 'ready' | 'error';
  dictionaryError?: string;
}

function Syllables({ readings }: { readings: CharReading[] }) {
  return (
    <span className="syllables">
      {readings.map((r, i) => (
        <span key={i} className={`tone tone-${r.spokenTone}`}>
          {r.spoken}
        </span>
      ))}
    </span>
  );
}

function ToneChanges({ readings }: { readings: CharReading[] }) {
  const changed = readings.filter((r) => r.spoken !== r.citation);
  if (!changed.length) return null;
  return (
    <p className="note">
      {changed.map((r) => (
        <span key={r.char}>
          {r.char} is written <strong>{r.citation}</strong> in the dictionary, but you say <strong>{r.spoken}</strong>{' '}
          here ({TONE_NAMES[r.spokenTone]}).{' '}
        </span>
      ))}
    </p>
  );
}

function Definitions({ info }: { info: WordInfo }) {
  if (!info.entries.length) return <p className="muted">This text is not in the dictionary.</p>;
  const matching = info.matchingCount > 0;
  const shown = (matching ? info.entries.slice(0, info.matchingCount) : info.entries).slice(0, 3);
  // The reading stands above the definitions, so show it here only when it is different.
  // The dictionary writes some words with a capital letter, such as "Zhong1 wen2".
  const heading = info.readings.map((r) => r.spoken).join(' ');
  const readings = shown.map((entry) => numberedToMarked(entry.pinyin));
  return (
    <>
      {!matching && <p className="muted">No entry matches the reading in this sentence. Other readings:</p>}
      {shown.map((entry, i) => (
        <div key={i} className="entry">
          {readings[i].toLowerCase() !== heading && readings[i] !== readings[i - 1] && (
            <span className={`pinyin tone-${toneOf(entry.pinyin.split(' ')[0])}`}>{readings[i]}</span>
          )}
          {readings[i] === readings[i - 1] && (
            <span className="muted also">
              Also{entry.traditional !== info.text && <span lang="zh-Hant"> {entry.traditional}</span>}
            </span>
          )}
          <ol>
            {entry.definitions.slice(0, 6).map((d, j) => (
              <li key={j}>{formatDefinition(d)}</li>
            ))}
          </ol>
        </div>
      ))}
    </>
  );
}

/** The first definitions of the entries that match the reading in context. The model uses them to pick the right sense. */
function meaningOf(info: WordInfo): string {
  const entries = info.matchingCount > 0 ? info.entries.slice(0, info.matchingCount) : info.entries.slice(0, 1);
  return entries
    .flatMap((e) => e.definitions.slice(0, 3))
    .filter((d) => !/^(old |unofficial |archaic |erroneous |ancient )?variant of /.test(d))
    .map(formatDefinition)
    .join('; ');
}

function Word({ info, large, examples }: { info: WordInfo; large?: boolean; examples?: boolean }) {
  const meaning = meaningOf(info);
  return (
    <section className="word">
      <div className={large ? 'headword large' : 'headword'} lang="zh-Hans">
        {info.text}
      </div>
      <Syllables readings={info.readings} />
      <ToneChanges readings={info.readings} />
      <Definitions info={info} />
      {HAS_SERVER && examples && meaning && canHaveExamples(info.text) && (
        <ExampleSentences key={`${info.text}|${meaning}`} word={info.text} meaning={meaning} />
      )}
    </section>
  );
}

function AllReadings({ list, current }: { list: CharacterReadings[]; current: CharReading[] }) {
  const multi = list.filter((c) => c.groups.length > 1);
  return (
    <section className="all-readings">
      <h3>All readings</h3>
      {list.map((c) => (
        <div key={c.char} className="reading-block">
          <div className="headword" lang="zh-Hans">
            {c.char}
          </div>
          {c.groups.length === 0 && <p className="muted">Not in the dictionary.</p>}
          <ul>
            {c.groups.map((g) => {
              const marked = numberedToMarked(g.pinyin);
              const tone = toneOf(g.pinyin) as Tone;
              const here = current.some((r) => r.char === c.char && r.citation.toLowerCase() === marked.toLowerCase());
              return (
                <li key={g.pinyin} className={here ? 'here' : undefined}>
                  <span className={`pinyin tone-${tone}`}>{marked}</span>
                  <span className="tone-name">{TONE_NAMES[tone]}</span>
                  {here && <span className="badge">this sentence</span>}
                  <span className="gloss">{g.entries[0].definitions.slice(0, 2).map(formatDefinition).join('; ')}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {multi.length === 0 && list.length > 0 && <p className="muted">Each character here has one reading.</p>}
    </section>
  );
}

/** A long highlight, such as the whole script, has thousands of words. Drawing them all stops the page. */
const WORDS_AT_ONCE = 30;

function Phrase({ text, words }: { text: string; words: WordInfo[] }) {
  const [limit, setLimit] = useState(WORDS_AT_ONCE);
  const more = Math.min(WORDS_AT_ONCE, words.length - limit);
  return (
    <>
      {/* A long highlight must not fill the panel. */}
      <div className={text.length > 12 ? 'headword' : 'headword large'} lang="zh-Hans">
        {text}
      </div>
      <Syllables readings={words.flatMap((w) => w.readings)} />
      <p className="muted">Words in this highlight:</p>
      {words.slice(0, limit).map((w, i) => (
        <Word key={i} info={w} />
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

/** One line for the closed card while the keyboard takes most of the screen. */
const Summary = memo(function Summary({ analysis, language }: { analysis: Lookup | null; language: Language }) {
  if (!analysis) {
    return (
      <span className="muted">
        {language === 'zh'
          ? 'Highlight Chinese text to see its pinyin.'
          : `Highlight ${languageInfo(language).name} text to see its meaning.`}
      </span>
    );
  }
  if (analysis.kind === 'words') {
    const [first] = analysis.words;
    const entry = analysis.words.length === 1 ? first.entries[0] : analysis.expression;
    return (
      <>
        <span className="summary-text" lang={analysis.language}>
          {analysis.text}
        </span>
        <span className="summary-pinyin">{entry?.senses[0]?.meaning}</span>
      </>
    );
  }
  const readings = analysis.kind === 'phrase' ? analysis.words.flatMap((w) => w.readings) : analysis.focus.readings;
  return (
    <>
      <span className="summary-text" lang="zh-Hans">
        {analysis.text}
      </span>
      <span className="summary-pinyin">
        {/* No phone is wide enough to show more than this. */}
        {readings.slice(0, 40).map((r, i) => (
          <span key={i} className={`tone-${r.spokenTone}`}>
            {r.spoken}{' '}
          </span>
        ))}
      </span>
    </>
  );
});

/** Draws again only when the lookup changes, and not when the card opens or closes. */
const Result = memo(function Result({ analysis, hasSelection, dictionary, dictionaryError, language }: Props) {
  let body;
  if (dictionary === 'loading') {
    body = <p className="muted">Loading dictionary…</p>;
  } else if (dictionary === 'error') {
    body = <p className="error">The dictionary did not load. {dictionaryError}</p>;
  } else if (!analysis) {
    body = (
      <p className="muted">
        {language !== 'zh'
          ? hasSelection
            ? 'The highlighted text has no words.'
            : `Highlight ${languageInfo(language).name} text in the editor to see its pronunciation and meaning.`
          : hasSelection
            ? 'The highlighted text has no Chinese characters.'
            : 'Highlight Chinese text in the editor to see its pinyin, tones and meaning.'}
      </p>
    );
  } else if (analysis.kind === 'words') {
    body = <WordsResult key={analysis.text} analysis={analysis} />;
  } else if (analysis.kind === 'character') {
    body = (
      <>
        <Word info={analysis.focus} large examples />
        {analysis.context && (
          <section className="context">
            <h3>In the word</h3>
            <Word info={analysis.context} />
          </section>
        )}
        <AllReadings list={analysis.allReadings} current={analysis.focus.readings} />
      </>
    );
  } else if (analysis.kind === 'word') {
    body = (
      <>
        <Word info={analysis.focus} large examples />
        <AllReadings list={analysis.allReadings} current={analysis.focus.readings} />
      </>
    );
  } else {
    body = <Phrase key={analysis.text} text={analysis.text} words={analysis.words} />;
  }
  return body;
});

export function Sidebar(props: Props) {
  const { analysis } = props;
  const { card, body: cardBody, open, setOpen, close } = useCard(analysis);

  return (
    <>
      <div className="card-scrim" data-open={open} aria-hidden="true" onClick={close} />
      <aside
        ref={card}
        className="sidebar"
        data-open={open}
        data-empty={analysis ? undefined : true}
        aria-label="Character information"
        aria-live="polite"
      >
        {/* The grip and the card shape show only on a phone. See styles.css. */}
        <button
          type="button"
          className="card-grip"
          aria-label={open ? 'Close card' : 'Open card'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span aria-hidden="true" />
        </button>
        <div className="card-summary" aria-hidden="true" onClick={() => setOpen(true)}>
          <Summary analysis={analysis} language={props.language} />
        </div>
        <div ref={cardBody} className="card-body" onClick={() => setOpen(true)} onFocus={() => setOpen(true)}>
          <Result {...props} />
          <footer>
            {props.language !== 'zh' ? (
              <>
                Dictionary: <a href="https://en.wiktionary.org">Wiktionary</a> and{' '}
                <a href={`${import.meta.env.BASE_URL}dict/LICENSE-${languageInfo(props.language).name.toLowerCase()}.txt`}>other sources</a>. An AI wrote some
                meanings. Licensed under{' '}
              </>
            ) : (
              <>
                Dictionary: <a href="https://cc-cedict.org">CC-CEDICT</a>, licensed under{' '}
              </>
            )}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
          </footer>
        </div>
      </aside>
    </>
  );
}
