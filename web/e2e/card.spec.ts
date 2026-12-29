import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';

const { defaultBrowserType: _unused, ...phone } = devices['iPhone 13'];
test.use(phone);

/** A real touch swipe, straight up (negative `dy`) or down from the point. */
async function swipe(session: CDPSession, x: number, y: number, dy: number) {
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / 8 }] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const card = (page: Page) => page.getByLabel('Character information');
/** The distance from the bottom of the screen to the top of the card. */
const shown = (page: Page) => card(page).evaluate((el) => window.innerHeight - el.getBoundingClientRect().top);

async function middle(page: Page, selector: string) {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText('他去银行了');
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(card(page).locator('.headword.large')).toHaveText('行');
});

test('waits closed at the bottom and shows the headword', async ({ page }) => {
  await expect(card(page)).toHaveAttribute('data-open', 'false');
  await expect.poll(() => shown(page)).toBeCloseTo(190, 0);
  await expect(card(page).locator('.headword.large')).toBeInViewport();
});

test('opens with a tap and closes with a tap outside', async ({ page }) => {
  await card(page).locator('.headword.large').tap();
  await expect(card(page)).toHaveAttribute('data-open', 'true');
  await expect.poll(() => shown(page)).toBeGreaterThan(500);
  // The highlight stays, so the card keeps its result.
  await expect(card(page).locator('.headword.large')).toHaveText('行');

  await page.touchscreen.tap(100, 40);
  await expect(card(page)).toHaveAttribute('data-open', 'false');

  await page.getByRole('button', { name: 'Open card' }).tap();
  await page.getByRole('button', { name: 'Close card' }).tap();
  await expect(card(page)).toHaveAttribute('data-open', 'false');
});

test('opens with a swipe up and closes with a swipe down', async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  const start = await middle(page, '.card-body > .headword.large, .card-body .word .headword.large');
  await swipe(session, start.x, start.y, -250);
  await expect(card(page)).toHaveAttribute('data-open', 'true');
  await expect.poll(() => shown(page)).toBeGreaterThan(500);
  await expect(card(page)).toHaveAttribute('data-open', 'true');

  // Inside an open card, a swipe up scrolls the content and the card stays open.
  const content = await middle(page, '.card-body');
  await swipe(session, content.x, content.y, -150);
  await expect.poll(() => page.locator('.card-body').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(card(page)).toHaveAttribute('data-open', 'true');

  const grip = await middle(page, '.card-grip');
  await swipe(session, grip.x, grip.y, 250);
  await expect(card(page)).toHaveAttribute('data-open', 'false');
  await expect.poll(() => shown(page)).toBeCloseTo(190, 0);
});

test('keeps the result in a shared script when the card opens', async ({ page }) => {
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('button', { name: 'Share' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Share this script' });
  await dialog.getByRole('button', { name: 'Create link' }).tap();
  await expect(dialog.getByLabel('Link')).toHaveValue(/\/s\//);
  await page.goto(await dialog.getByLabel('Link').inputValue());
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
  await page.locator('.editor-surface p').evaluate((p) => getSelection()!.setBaseAndExtent(p.firstChild!, 3, p.firstChild!, 4));
  await expect(card(page).locator('.headword.large')).toHaveText('行');

  await page.getByRole('button', { name: 'Open card' }).tap();
  await expect.poll(() => shown(page)).toBeGreaterThan(500);
  await expect(card(page).locator('.headword.large')).toHaveText('行');
});
