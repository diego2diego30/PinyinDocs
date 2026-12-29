import { devices, expect, test, type Page } from '@playwright/test';

const { defaultBrowserType: _unused, ...phone } = devices['iPhone 13'];
test.use(phone);

const KEYBOARD = 300;
const card = (page: Page) => page.getByLabel('Character information');
const top = (page: Page) => card(page).evaluate((el) => Math.round(el.getBoundingClientRect().top));
const screen = (page: Page) => page.evaluate(() => window.innerHeight);

/** Chromium has no on-screen keyboard. This gives the page the same events that iOS gives. */
async function keyboard(page: Page, height: number, delay = 0) {
  await page.evaluate(
    ([height, delay]) =>
      setTimeout(() => {
        const full = window.innerHeight;
        Object.defineProperty(visualViewport, 'height', { get: () => full - height, configurable: true });
        visualViewport!.dispatchEvent(new Event('resize'));
      }, delay),
    [height, delay],
  );
}

async function write(page: Page, lines: string[]) {
  await page.locator('.editor-surface').click();
  for (const [i, line] of lines.entries()) {
    if (i) await page.keyboard.press('Enter');
    await page.keyboard.insertText(line);
  }
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
}

/** Records the top of the card on the screen, or in the app, in every frame until it is at rest. */
async function record(page: Page, inside: 'screen' | 'app', action: () => Promise<void>) {
  await card(page).evaluate((el, inside) => {
    const app = document.querySelector('.app')!;
    const tops: number[] = ((window as any).tops = []);
    const end = performance.now() + 1200;
    const frame = () => {
      tops.push(el.getBoundingClientRect().top - (inside === 'app' ? app.getBoundingClientRect().top : 0));
      if (performance.now() < end) requestAnimationFrame(frame);
      else (window as any).done = true;
    };
    (window as any).done = false;
    frame();
  }, inside);
  await action();
  await page.waitForFunction(() => (window as any).done);
  return page.evaluate(() => (window as any).tops as number[]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
});

test('shows one thin row above the keyboard, and does not follow page movement', async ({ page }) => {
  await write(page, ['你还']);
  await keyboard(page, KEYBOARD);
  await page.keyboard.press('Meta+a');
  const expected = (await screen(page)) - KEYBOARD - 72;
  await expect.poll(() => top(page)).toBe(expected);
  const row = page.locator('.card-summary');
  await expect(row).toHaveCSS('opacity', '1');
  await expect(row).toHaveText(/你还\s*nǐ hái/);

  await page.waitForTimeout(400); // The jump for a new result ends first.
  const report = (offsets: number[]) => () =>
    page.evaluate(async (offsets) => {
      for (const offset of offsets) {
        Object.defineProperty(visualViewport, 'offsetTop', { get: () => offset, configurable: true });
        visualViewport!.dispatchEvent(new Event('scroll'));
        await new Promise((r) => setTimeout(r, 60));
      }
    }, offsets);
  // iOS reports this while the keyboard opens, and the screen does not move. Before, the whole app jumped.
  const tops = await record(page, 'screen', report([370, 330, 260, 90, 0]));
  expect(new Set(tops.map(Math.round))).toEqual(new Set([expected]));
  const app = page.locator('.app');
  await expect(app).toHaveCSS('top', '0px');
  // A movement that stays is real, so the app follows it.
  await report([120])();
  await expect(app).toHaveCSS('top', '120px');
  await report([0])();
  await expect(app).toHaveCSS('top', '0px');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('opens in one smooth movement while the keyboard closes', async ({ page }) => {
  await write(page, ['你还']);
  await keyboard(page, KEYBOARD);
  await page.keyboard.press('Meta+a');
  await expect.poll(() => top(page)).toBe((await screen(page)) - KEYBOARD - 72);
  await page.waitForTimeout(400);
  const start = await top(page);

  const tops = await record(page, 'screen', async () => {
    await page.locator('.card-summary').tap();
    // iOS reports the closed keyboard late.
    await keyboard(page, 0, 350);
  });
  const end = Math.round((await screen(page)) * 0.14);
  expect(Math.abs(tops.at(-1)! - end)).toBeLessThan(2);
  // It never jumps down below its start, and goes past the end only by the small spring.
  expect(Math.max(...tops)).toBeLessThan(start + 3);
  expect(Math.min(...tops)).toBeGreaterThan(end - 25);
  // It passes through the middle, so it does not jump to the end.
  expect(tops.filter((t) => t < start - 30 && t > end + 30).length).toBeGreaterThan(2);
  await expect(card(page)).toHaveAttribute('data-open', 'true');
});

test('clears the browser selection when the card opens, and marks the text instead', async ({ page }) => {
  await write(page, ['你还']);
  await page.keyboard.press('Meta+a');
  await expect(page.locator('.lookup-mark')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open card' }).tap();
  await expect(card(page)).toHaveAttribute('data-open', 'true');
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
  await expect(page.locator('.editor-surface')).not.toBeFocused();
  await expect(page.locator('.lookup-mark')).toHaveText('你还');

  await page.getByRole('button', { name: 'Close card' }).tap();
  await expect(card(page)).toHaveAttribute('data-open', 'false');
  await expect(card(page).locator('.headword.large')).toHaveText('你还');
  await expect(page.locator('.lookup-mark')).toHaveText('你还');

  // The next tap in the script starts again, and typing does not replace the marked text.
  await page.locator('.editor-surface').tap();
  await expect(page.locator('.lookup-mark')).toHaveCount(0);
  await page.keyboard.press('End');
  await page.keyboard.insertText('好');
  await expect(page.locator('.editor-surface')).toHaveText('你还好');
});

test('shows the pinyin of a phrase on the closed card', async ({ page }) => {
  await write(page, ['你还']);
  await page.keyboard.press('Meta+a');
  const pinyin = page.locator('.card-body > .syllables');
  await expect(pinyin).toHaveText('nǐhái');
  await page.waitForTimeout(400);
  const box = (await pinyin.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(await screen(page));
});

test('scrolls the script and not the page, and keeps the cursor above the card', async ({ page }) => {
  await write(page, Array.from({ length: 25 }, () => '你好'));
  await keyboard(page, KEYBOARD);
  await expect.poll(() => top(page)).toBe((await screen(page)) - KEYBOARD - 72);
  await page.keyboard.insertText('谢谢');
  const last = page.locator('.editor-surface p').last();
  await expect.poll(async () => { const b = (await last.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(await top(page));
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  expect(await page.locator('.page').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test('a tap gives the focus without page movement and puts the cursor at the tap', async ({ page }) => {
  await write(page, ['你好谢谢']);
  await page.locator('.editor-surface').blur();
  await page.evaluate(() => {
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (options) {
      if (this.matches('.editor-surface')) (window as any).focusOptions = options;
      focus.call(this, options);
    };
  });
  const line = (await page.locator('.editor-surface p').boundingBox())!;
  await page.touchscreen.tap(line.x + 44, line.y + line.height / 2);
  await expect(page.locator('.editor-surface')).toBeFocused();
  expect(await page.evaluate(() => (window as any).focusOptions)).toEqual({ preventScroll: true });
  await page.waitForTimeout(100);
  await page.keyboard.insertText('们');
  await expect(page.locator('.editor-surface')).toHaveText('你好们谢谢');
});
