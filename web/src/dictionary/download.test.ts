import { afterEach, expect, test, vi } from 'vitest';
import { dictionaryText } from './download';

const V1 = 'https://example.org/app/dict/cedict.txt?v=1';
const V2 = 'https://example.org/app/dict/cedict.txt?v=2';

/** The parts of the browser storage that the code uses. */
function fakeStorage(put = async (_url: string) => {}) {
  const files = new Map<string, Response>();
  const cache = {
    match: async (url: string) => files.get(url)?.clone(),
    put: async (url: string, response: Response) => {
      await put(url);
      files.set(url, response);
    },
    keys: async () => [...files.keys()].map((url) => ({ url })),
    delete: async (request: { url: string }) => files.delete(request.url),
  };
  return { files, storage: { open: async () => cache } as unknown as CacheStorage };
}

const answer = (text: string, status = 200) => {
  const get = vi.fn(async () => new Response(text, { status }));
  vi.stubGlobal('fetch', get);
  return get;
};

afterEach(() => vi.unstubAllGlobals());

test('downloads the dictionary once, then reads the saved copy', async () => {
  const { files, storage } = fakeStorage();
  const get = answer('one');
  expect(await dictionaryText(V1, storage)).toBe('one');
  await vi.waitFor(() => expect(files.has(V1)).toBe(true));
  expect(await dictionaryText(V1, storage)).toBe('one');
  expect(get).toHaveBeenCalledTimes(1);
});

test('replaces an old version, and keeps the file of another site', async () => {
  const { files, storage } = fakeStorage();
  const other = 'https://example.org/other/dict/cedict.txt?v=1';
  files.set(other, new Response('other'));
  files.set(V1, new Response('one'));
  answer('two');
  expect(await dictionaryText(V2, storage)).toBe('two');
  await vi.waitFor(() => expect([...files.keys()]).toEqual([other, V2]));
});

test('works when nothing can be saved: no storage, blocked storage, or a full device', async () => {
  answer('one');
  expect(await dictionaryText(V1, undefined)).toBe('one');
  const blocked = { open: () => Promise.reject(new Error('blocked')) } as unknown as CacheStorage;
  expect(await dictionaryText(V1, blocked)).toBe('one');
  const full = fakeStorage(() => Promise.reject(new Error('full')));
  expect(await dictionaryText(V1, full.storage)).toBe('one');
});

test('reports a failed download and does not save it', async () => {
  const { files, storage } = fakeStorage();
  answer('error page', 500);
  await expect(dictionaryText(V1, storage)).rejects.toThrow('HTTP 500');
  expect(files.size).toBe(0);
});
