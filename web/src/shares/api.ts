import type { JSONContent } from '@tiptap/react';

export type ShareErrorKind = 'offline' | 'unreachable' | 'not-found' | 'forbidden' | 'other';

/** The message is safe to show to the user. */
export class ShareError extends Error {
  constructor(
    message: string,
    readonly kind: ShareErrorKind,
  ) {
    super(message);
  }
}

/** Returns the token when the address is a shared script, such as /s/<22 characters>. */
export function parseSharePath(pathname: string): string | null {
  return /^\/s\/([A-Za-z0-9_-]{22})\/?$/.exec(pathname)?.[1] ?? null;
}

export const shareUrl = (token: string, origin = window.location.origin) => `${origin}/s/${token}`;

async function call(path: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/shares${path}`, init);
  } catch {
    throw navigator.onLine
      ? new ShareError('Could not reach the server. Try again.', 'unreachable')
      : new ShareError('You are offline. Sharing needs an internet connection.', 'offline');
  }
  if (response.status === 204) return null;

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body as { error?: unknown } | null)?.error;
    throw new ShareError(
      typeof message === 'string' ? message : `The server returned an error (HTTP ${response.status}).`,
      response.status === 404 ? 'not-found' : response.status === 403 ? 'forbidden' : 'other',
    );
  }
  return body;
}

const invalid = () => new ShareError('The server sent an answer the app does not know.', 'other');
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const withKey = (key: string) => ({ Authorization: `Bearer ${key}` });
const json = (title: string, content: JSONContent) => ({
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title, content }),
});

export async function createShare(title: string, content: JSONContent) {
  const body = await call('', { method: 'POST', ...json(title, content) });
  if (!isObject(body) || typeof body.token !== 'string' || typeof body.manageKey !== 'string') throw invalid();
  return { token: body.token, manageKey: body.manageKey };
}

export async function updateShare(token: string, manageKey: string, title: string, content: JSONContent) {
  const init = json(title, content);
  await call(`/${token}`, { method: 'PUT', headers: { ...init.headers, ...withKey(manageKey) }, body: init.body });
}

/** A share that is already gone counts as stopped. */
export async function deleteShare(token: string, manageKey: string) {
  try {
    await call(`/${token}`, { method: 'DELETE', headers: withKey(manageKey) });
  } catch (error) {
    if (!(error instanceof ShareError && error.kind === 'not-found')) throw error;
  }
}

export async function getShare(token: string) {
  const body = await call(`/${token}`);
  if (!isObject(body) || typeof body.title !== 'string' || !isObject(body.content)) throw invalid();
  return { title: body.title, content: body.content as JSONContent };
}
