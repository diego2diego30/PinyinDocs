import { pinyin } from 'pinyin-pro';
import { useEffect, useRef, useState } from 'react';
import { ExamplesError, requestExamples, type Example } from '../examples/api';
import { exampleCache } from '../examples/cache';

type State =
  | { status: 'checking' }
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; examples: Example[] }
  | { status: 'error'; message: string };

interface Props {
  word: string;
  meaning: string;
}

export function ExampleSentences({ word, meaning }: Props) {
  const [state, setState] = useState<State>({ status: 'checking' });
  const abort = useRef<AbortController>(undefined);

  // Sentences saved on this device show at once, without a button press or a network call.
  useEffect(() => {
    let cancelled = false;
    exampleCache()
      .then((cache) => cache.get(word, meaning))
      .catch(() => undefined)
      .then((saved) => {
        if (!cancelled) setState(saved ? { status: 'ready', examples: saved } : { status: 'idle' });
      });
    return () => {
      cancelled = true;
      abort.current?.abort();
    };
  }, [word, meaning]);

  const generate = async () => {
    abort.current?.abort();
    const controller = (abort.current = new AbortController());
    setState({ status: 'loading' });
    try {
      const examples = await requestExamples(word, meaning, controller.signal);
      if (controller.signal.aborted) return;
      setState({ status: 'ready', examples });
      exampleCache()
        .then((cache) => cache.put(word, meaning, examples))
        .catch(() => undefined);
    } catch (error) {
      if (controller.signal.aborted) return;
      setState({
        status: 'error',
        message: error instanceof ExamplesError ? error.message : 'Something went wrong. Try again.',
      });
    }
  };

  return (
    <section className="examples">
      <h3>Example sentences</h3>
      {state.status === 'checking' && <p className="muted">Checking saved sentences…</p>}
      {(state.status === 'idle' || state.status === 'error') && (
        <>
          {state.status === 'error' && (
            <p className="error" role="alert">
              {state.message}
            </p>
          )}
          <button onClick={() => void generate()}>{state.status === 'error' ? 'Try again' : 'Show example sentences'}</button>
          {state.status === 'idle' && (
            <p className="muted small">An AI model writes simple sentences for you. It needs internet the first time.</p>
          )}
        </>
      )}
      {state.status === 'loading' && <p className="muted">Writing sentences…</p>}
      {state.status === 'ready' && (
        <>
          <ul className="sentences">
            {state.examples.map((example) => (
              <li key={example.hanzi}>
                <span className="hanzi" lang="zh-Hans">
                  {example.hanzi}
                </span>
                <span className="sentence-pinyin">{pinyin(example.hanzi, { nonZh: 'removed' })}</span>
                <span className="english">{example.english}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">Written by an AI model. Ask your teacher if a sentence looks wrong.</p>
        </>
      )}
    </section>
  );
}
