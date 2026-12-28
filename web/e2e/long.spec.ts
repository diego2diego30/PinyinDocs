import { expect, test, type Page } from '@playwright/test';

const LINE = '今天天气很好，我们一起去银行取钱，然后去学校学习中文。';
const card = (page: Page) => page.getByLabel('Character information');
const words = (page: Page) => card(page).locator('.word');

async function lookUp(page: Page, text: string) {
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText(text);
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.keyboard.press('ControlOrMeta+a');
  await expect(card(page)).toContainText('Words in this highlight');
}

test.beforeEach(async ({ page }) => {
  // The panel calls this for each definition that it draws.
  await page.addInitScript(() => {
    const replace = String.prototype.replace;
    (window as any).drawn = 0;
    String.prototype.replace = function (this: string, ...args: any) {
      if (args[0] instanceof RegExp && args[0].source === '^CL:') (window as any).drawn++;
      return replace.apply(this, args);
    } as any;
  });
  await page.goto('/');
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
});

test('a long highlight shows 30 words, and a button shows the others', async ({ page }) => {
  await lookUp(page, LINE.repeat(5));
  const total = Number((await card(page).getByText(/^30 of \d+$/).textContent())!.split(' ')[2]);
  expect(total).toBeGreaterThan(60);
  await expect(words(page)).toHaveCount(30);
  // The pinyin of the whole highlight is still there.
  await expect(card(page).locator('.syllables').first().locator('.tone')).toHaveCount(5 * 24);

  await card(page).getByRole('button', { name: 'Show 30 more words' }).click();
  await expect(words(page)).toHaveCount(60);
  while (await card(page).getByRole('button', { name: /^Show \d+ more word/ }).count()) {
    await card(page).getByRole('button', { name: /^Show \d+ more word/ }).click();
  }
  await expect(words(page)).toHaveCount(total);

  // A new highlight starts with 30 words again.
  await page.locator('.editor-surface').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText('谢谢');
  await page.keyboard.press('ControlOrMeta+a');
  await expect(card(page)).toContainText(`30 of ${total + 1}`);
  await expect(words(page)).toHaveCount(30);
});

test('a short highlight has no button', async ({ page }) => {
  await lookUp(page, LINE);
  await expect(words(page)).not.toHaveCount(0);
  await expect(card(page).getByRole('button', { name: /more word/ })).toHaveCount(0);
});

test('the card opens and closes without drawing the words again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await lookUp(page, LINE.repeat(3));
  const drawn = () => page.evaluate(() => (window as any).drawn as number);
  const before = await drawn();
  expect(before).toBeGreaterThan(30);
  await page.getByRole('button', { name: 'Open card' }).click();
  await expect(card(page)).toHaveAttribute('data-open', 'true');
  await page.getByRole('button', { name: 'Close card' }).click();
  await expect(card(page)).toHaveAttribute('data-open', 'false');
  expect(await drawn()).toBe(before);
});
