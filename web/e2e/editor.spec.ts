import { expect, test, type Page } from '@playwright/test';

async function write(page: Page, text: string) {
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText(text);
  // The editor reports a change only after it has read the typed text. Moving the cursor before that
  // lets the late update overwrite the highlight, which a person typing by hand cannot cause.
  const status = page.getByRole('status');
  await expect(status).toHaveText('Saving…');
  await expect(status).toHaveText('Saved on this device');
}

/** Highlights `count` characters starting `offset` characters from the start of the line. */
async function highlight(page: Page, offset: number, count: number) {
  await page.keyboard.press('Home');
  for (let i = 0; i < offset; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.down('Shift');
  for (let i = 0; i < count; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.editor-surface')).toBeVisible();
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
});

test('shows the reading in context and all readings for a highlighted character', async ({ page }) => {
  await write(page, '他去银行了');
  await highlight(page, 3, 1);

  const sidebar = page.getByLabel('Character information');
  await expect(sidebar.locator('.headword.large')).toHaveText('行');
  await expect(sidebar.locator('.syllables').first()).toHaveText('háng');
  await expect(sidebar).toContainText('In the word');
  await expect(sidebar).toContainText('银行');
  await expect(sidebar).toContainText('bank');
  await expect(sidebar.locator('.all-readings li')).toHaveCount(3);
  await expect(sidebar.locator('.all-readings li.here')).toContainText('háng');
  await expect(sidebar.locator('.all-readings')).toContainText('xíng');
  await expect(sidebar.locator('.all-readings')).toContainText('héng');
});

test('explains a tone change', async ({ page }) => {
  await write(page, '我是一个学生');
  await highlight(page, 2, 1);
  await expect(page.locator('.syllables').first()).toHaveText('yí');
  await expect(page.locator('.note').first()).toContainText('yī');
});

test('shows a reading once, and puts another form of the character under "Also"', async ({ page }) => {
  await write(page, '你有一个中文');
  await highlight(page, 0, 1);
  const word = page.locator('.word').first();
  await expect(word.locator('.syllables')).toHaveText('nǐ');
  await expect(word.locator('.entry')).toHaveCount(2);
  await expect(word.locator('.entry .pinyin')).toHaveCount(0);
  await expect(word.locator('.also')).toHaveText('Also 妳');

  // A capital letter alone is not a different reading.
  await highlight(page, 4, 2);
  await expect(word.locator('.syllables')).toHaveText('zhōngwén');
  await expect(word.locator('.entry .pinyin')).toHaveCount(0);

  // The dictionary reading stays when it is not the spoken one.
  await highlight(page, 2, 1);
  await expect(word.locator('.syllables')).toHaveText('yí');
  await expect(word.locator('.entry .pinyin').first()).toHaveText('yī');
});

test('describes a highlighted word and a longer phrase', async ({ page }) => {
  await write(page, '我喜欢学习中文。');
  await highlight(page, 1, 2);
  await expect(page.locator('.headword.large')).toHaveText('喜欢');
  await expect(page.locator('.sidebar')).toContainText('to like');

  await highlight(page, 0, 8);
  await expect(page.locator('.word')).toHaveCount(4);
});

test('says so when the highlight has no Chinese', async ({ page }) => {
  await write(page, 'hello 你好');
  await highlight(page, 0, 5);
  await expect(page.locator('.sidebar')).toContainText('no Chinese characters');
});

test('saves on this device and restores after a reload', async ({ page }) => {
  await page.getByLabel('Script title').fill('第一课');
  await write(page, '你好');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.reload();
  await expect(page.getByLabel('Script title')).toHaveValue('第一课');
  await expect(page.locator('.editor-surface')).toContainText('你好');
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.locator('.editor-surface')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);

  await write(page, '谢谢');
  await highlight(page, 0, 1);
  await expect(page.locator('.syllables').first()).toHaveText('xiè');
});

test('keeps the title when the content is saved later', async ({ page }) => {
  await page.getByLabel('Script title').fill('第一课');
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');

  // The title is saved by now, so this save carries only the new text.
  await write(page, '你好');
  await page.reload();
  await expect(page.getByLabel('Script title')).toHaveValue('第一课');
  await expect(page.locator('.editor-surface')).toContainText('你好');
});
