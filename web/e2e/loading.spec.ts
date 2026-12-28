import { expect, test as base, type Page } from '@playwright/test';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** Stands between the browser and the site, and sees each download, also those of workers. */
interface Site {
  url: string;
  dictionaryDownloads: () => number;
  /** Runs before the dictionary is sent. A number is sent as an error. */
  onDictionary: (action: () => Promise<number | void>) => void;
}

const test = base.extend<{ site: Site }>({
  site: async ({ baseURL }, use) => {
    let downloads = 0;
    let action: () => Promise<number | void> = async () => {};
    const server = http.createServer(async (req, res) => {
      if (req.url!.startsWith('/dict/cedict.txt')) {
        downloads++;
        const status = await action();
        if (status) return void res.writeHead(status).end();
      }
      const upstream = http.request(baseURL + req.url!, { method: req.method, headers: req.headers }, (answer) => {
        res.writeHead(answer.statusCode!, answer.headers);
        answer.pipe(res);
      });
      upstream.on('error', () => res.destroy());
      req.pipe(upstream);
    });
    await new Promise<void>((done) => server.listen(0, done));
    await use({
      url: `http://localhost:${(server.address() as AddressInfo).port}/`,
      dictionaryDownloads: () => downloads,
      onDictionary: (next) => (action = next),
    });
    server.closeAllConnections();
    server.close();
  },
});

async function write(page: Page, text: string) {
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText(text);
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
}

const selectAll = async (page: Page) => {
  await page.locator('.editor-surface').click();
  await page.keyboard.press('ControlOrMeta+a');
};

const saved = (page: Page) =>
  page.evaluate(async () => (await (await caches.open('pinyindocs-dictionary')).keys()).length);

test('downloads the dictionary once, and lookups work after a reload and offline', async ({ page, context, site }) => {
  await page.goto(site.url);
  await write(page, '银行');
  await selectAll(page);
  await expect(page.locator('.syllables').first()).toHaveText('yínháng');
  // The service worker downloads its files in the background. Before, the dictionary was one of them.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => saved(page)).toBe(1);
  expect(site.dictionaryDownloads()).toBe(1);

  await page.reload();
  await selectAll(page);
  await expect(page.locator('.syllables').first()).toHaveText('yínháng');
  expect(site.dictionaryDownloads()).toBe(1);

  await context.setOffline(true);
  await page.reload();
  await selectAll(page);
  await expect(page.locator('.syllables').first()).toHaveText('yínháng');
  expect(site.dictionaryDownloads()).toBe(1);
});

test('the script works while the dictionary loads, and the lookup shows when it is ready', async ({ page, site }) => {
  let send = () => {};
  site.onDictionary(() => new Promise((done) => (send = done)));
  await page.goto(site.url);
  await write(page, '银行');
  await selectAll(page);
  await expect(page.getByText('Loading dictionary…')).toBeVisible();
  send();
  await expect(page.locator('.syllables').first()).toHaveText('yínháng');
});

test('says that the dictionary did not load, and tries again after a reload', async ({ page, site }) => {
  site.onDictionary(async () => 500);
  await page.goto(site.url);
  await expect(page.getByText('The dictionary did not load. Dictionary download failed (HTTP 500)')).toBeVisible();
  site.onDictionary(async () => {});
  await page.reload();
  await expect(page.getByText('Highlight Chinese text in the editor')).toBeVisible();
});

test('a highlight without Chinese text gets a message, and a cleared highlight clears the result', async ({ page, site }) => {
  await page.goto(site.url);
  await write(page, 'hello');
  await selectAll(page);
  await expect(page.getByText('The highlighted text has no Chinese characters.')).toBeVisible();
  await page.keyboard.insertText('银行');
  await selectAll(page);
  await expect(page.locator('.syllables').first()).toHaveText('yínháng');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Highlight Chinese text in the editor')).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`at ${width} px the top bar shows before the program starts, and does not move after`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    let start = () => {};
    const started = new Promise<void>((done) => (start = done));
    await page.route('**/assets/index-*.js', async (route) => {
      await started;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });
    const bar = page.locator('.topbar');
    const name = page.getByRole('heading', { name: 'PinyinDocs' });
    await expect(name).toBeVisible();
    await expect(bar).toContainText('Loading…');
    const before = [await bar.boundingBox(), await name.boundingBox()];
    start();
    await expect(page.locator('.editor-surface')).toBeVisible();
    expect([await bar.boundingBox(), await name.boundingBox()]).toEqual(before);
  });
}
