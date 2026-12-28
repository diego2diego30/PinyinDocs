import { devices, expect, test, type Page } from '@playwright/test';

const { defaultBrowserType: _unused, ...phone } = devices['iPhone 13'];
test.use(phone);

const editor = (page: Page) => page.locator('.editor-surface');

/** Chromium has no on-screen keyboard. So the tests record what decides the page movement on iOS. */
interface Seen {
  stopped: boolean[];
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
  await editor(page).click();
  await page.keyboard.insertText('喝咯');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('他去银行了');
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await editor(page).evaluate((el) => (el as HTMLElement).blur());
  await page.evaluate(() => {
    const stopped: boolean[] = ((window as unknown as Seen).stopped = []);
    window.addEventListener('touchend', (e) => stopped.push(e.defaultPrevented));
  });
});

const stopped = (page: Page) => page.evaluate(() => (window as unknown as Seen).stopped);

/** Taps, types one mark, and returns the lines of the script. */
async function tapAndType(page: Page, x: number, y: number) {
  await page.touchscreen.tap(x, y);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.insertText('｜');
  return editor(page).locator('p').allTextContents();
}

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test('a tap on the white margin beside a line puts the cursor in that line', async ({ page }) => {
  const paper = await box(page, '.page');
  const line = await box(page, '.editor-surface p');
  const lines = await tapAndType(page, paper.x + paper.width - 5, line.y + line.height / 2);
  expect(lines).toEqual(['喝咯｜', '他去银行了']);
  expect(await stopped(page)).toEqual([true]);
});

test('a tap below the script puts the cursor at its end', async ({ page }) => {
  const paper = await box(page, '.page');
  const lines = await tapAndType(page, paper.x + paper.width / 2, paper.y + paper.height - 8);
  expect(lines).toEqual(['喝咯', '他去银行了｜']);
  expect(await stopped(page)).toEqual([true]);
});

test('a tap on the text stays a normal tap', async ({ page }) => {
  const line = await box(page, '.editor-surface p');
  await page.touchscreen.tap(line.x + 11, line.y + line.height / 2);
  await expect(editor(page)).toBeFocused();
  expect(await stopped(page)).toEqual([false]);
});

test('a tap on white space keeps the focus in the script', async ({ page }) => {
  const paper = await box(page, '.page');
  await page.touchscreen.tap(paper.x + paper.width / 2, paper.y + paper.height - 8);
  await page.touchscreen.tap(paper.x + 5, paper.y + paper.height - 8);
  await expect(editor(page)).toBeFocused();
  expect(await stopped(page)).toEqual([true, true]);
});

test('the title keeps its own taps', async ({ page }) => {
  const title = page.getByLabel('Script title');
  await title.tap();
  await expect(title).toBeFocused();
  const paper = await box(page, '.page');
  // A tap on the margin leaves the title and does not open the script.
  await page.touchscreen.tap(paper.x + 5, paper.y + paper.height - 8);
  await expect(editor(page)).not.toBeFocused();
  expect(await stopped(page)).toEqual([false, false]);
});
