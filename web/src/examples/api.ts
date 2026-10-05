export interface Example {
  hanzi: string;
  english: string;
}

/** The message is safe to show to the user. */
export class ExamplesError extends Error {}

/** The server accepts only 1 to 8 Chinese characters. */
export const canHaveExamples = (word: string) => /^\p{Script=Han}{1,8}$/u.test(word);

function isExampleList(value: unknown): value is Example[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) => typeof item?.hanzi === 'string' && typeof item?.english === 'string' && item.hanzi.length > 0,
    )
  );
}

export async function requestExamples(word: string, meaning: string, signal?: AbortSignal): Promise<Example[]> {
  let response: Response;
  try {
    response = await fetch('/api/examples', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ word, meaning: meaning.slice(0, 300) }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ExamplesError(
      navigator.onLine
        ? 'Could not reach the server. Try again.'
        : 'You are offline. New example sentences need an internet connection. Sentences you already opened still work.',
    );
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body as { error?: unknown } | null)?.error;
    throw new ExamplesError(
      typeof message === 'string' ? message : `The server returned an error (HTTP ${response.status}).`,
    );
  }
  const examples = (body as { examples?: unknown } | null)?.examples;
  if (!isExampleList(examples) || examples.length === 0) throw new ExamplesError('The server sent sentences in a format the app does not know.');
  return examples;
}
