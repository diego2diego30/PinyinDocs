const CACHE_NAME = 'pinyindocs-dictionary';

/**
 * Downloads the dictionary once and keeps it on this device, so lookups also work offline.
 * `url` holds the version of the dictionary. `storage` exists only on HTTPS and localhost.
 */
export async function dictionaryText(
  url: string,
  storage: CacheStorage | undefined = globalThis.caches,
): Promise<string> {
  // Storage can be full or blocked. The dictionary must still load then.
  const cache = await storage?.open(CACHE_NAME).catch(() => undefined);
  const saved = await cache?.match(url).catch(() => undefined);
  if (saved) return saved.text();

  const response = await fetch(url);
  if (!response.ok) throw new Error(`Dictionary download failed (HTTP ${response.status})`);
  if (cache) void save(cache, url, response.clone()).catch(() => undefined);
  return response.text();
}

async function save(cache: Cache, url: string, response: Response) {
  await cache.put(url, response);
  const { pathname } = new URL(url);
  for (const old of await cache.keys()) {
    if (old.url !== url && new URL(old.url).pathname === pathname) await cache.delete(old);
  }
}
