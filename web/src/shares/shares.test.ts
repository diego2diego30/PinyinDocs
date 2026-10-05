import { afterEach, describe, expect, it, vi } from 'vitest';
import { createShare, deleteShare, getShare, parseSharePath, ShareError, shareUrl, updateShare } from './api';

const content = { type: 'doc', content: [{ type: 'paragraph' }] };
const TOKEN = 'a'.repeat(22);
const KEY = 'k'.repeat(43);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const stubFetch = (response: Response | Error) => {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('parseSharePath', () => {
  it.each([
    [`/s/${TOKEN}`, TOKEN],
    [`/s/${TOKEN}/`, TOKEN],
    ['/s/Ab-_Cd0123456789AbCdEf', 'Ab-_Cd0123456789AbCdEf'],
    ['/', null],
    ['/s/', null],
    [`/s/${'a'.repeat(21)}`, null],
    [`/s/${'a'.repeat(23)}`, null],
    [`/s/${'a'.repeat(21)}!`, null],
    [`/x/${TOKEN}`, null],
    [`/s/${TOKEN}/extra`, null],
  ])('%s → %s', (path, expected) => expect(parseSharePath(path)).toBe(expected));
});

describe('shareUrl', () => {
  it('builds the address people open', () => {
    expect(shareUrl(TOKEN, 'https://pinyindocs.example')).toBe(`https://pinyindocs.example/s/${TOKEN}`);
  });
});

describe('createShare', () => {
  it('posts the title and content and returns the token and key', async () => {
    const fetchMock = stubFetch(json({ token: TOKEN, manageKey: KEY, updatedAt: 1 }, 201));
    expect(await createShare('第一课', content)).toEqual({ token: TOKEN, manageKey: KEY });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/shares');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ title: '第一课', content });
  });

  it.each([{}, { token: TOKEN }, { token: 5, manageKey: KEY }, null])('rejects the answer %j', async (body) => {
    stubFetch(json(body, 201));
    await expect(createShare('x', content)).rejects.toThrow(ShareError);
  });
});

describe('updateShare', () => {
  it('sends the key in the Authorization header, not in the body or address', async () => {
    const fetchMock = stubFetch(json({ updatedAt: 2 }));
    await updateShare(TOKEN, KEY, 'x', content);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/shares/${TOKEN}`);
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(init.body).not.toContain(KEY);
    expect(url).not.toContain(KEY);
  });
});

describe('deleteShare', () => {
  it('sends the key and accepts the empty answer', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }));
    await expect(deleteShare(TOKEN, KEY)).resolves.toBeUndefined();
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe('DELETE');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
  });

  it('counts a share that is already gone as stopped', async () => {
    stubFetch(json({ error: 'gone' }, 404));
    await expect(deleteShare(TOKEN, KEY)).resolves.toBeUndefined();
  });

  it('reports a wrong key', async () => {
    stubFetch(json({ error: 'The management key is missing or wrong.' }, 403));
    await expect(deleteShare(TOKEN, KEY)).rejects.toMatchObject({ kind: 'forbidden' });
  });
});

describe('getShare', () => {
  it('returns the title and content', async () => {
    stubFetch(json({ title: '第一课', content, updatedAt: 1 }));
    expect(await getShare(TOKEN)).toEqual({ title: '第一课', content });
  });

  it('uses the kind not-found for an unknown share', async () => {
    stubFetch(json({ error: 'This shared script does not exist or is no longer shared.' }, 404));
    await expect(getShare(TOKEN)).rejects.toMatchObject({ kind: 'not-found', message: expect.stringContaining('does not exist') });
  });

  it.each([{ title: 5, content }, { title: 'x' }, { title: 'x', content: 'text' }, null])('rejects the answer %j', async (body) => {
    stubFetch(json(body));
    await expect(getShare(TOKEN)).rejects.toThrow(ShareError);
  });
});

describe('errors', () => {
  it('says the device is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    stubFetch(new TypeError('Failed to fetch'));
    await expect(getShare(TOKEN)).rejects.toMatchObject({ kind: 'offline', message: expect.stringContaining('offline') });
  });

  it('says the server could not be reached when the device is online', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    stubFetch(new TypeError('Failed to fetch'));
    await expect(getShare(TOKEN)).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('gives a plain message when the error body is not JSON', async () => {
    stubFetch(new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(getShare(TOKEN)).rejects.toMatchObject({ kind: 'other', message: expect.stringContaining('HTTP 502') });
  });

  it('shows the message the server sent', async () => {
    stubFetch(json({ error: 'Too many requests. Wait a minute and try again.' }, 429));
    await expect(createShare('x', content)).rejects.toThrow('Too many requests. Wait a minute and try again.');
  });
});
