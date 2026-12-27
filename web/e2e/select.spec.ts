import { expect, test, type Page } from '@playwright/test';

/** Command+A on a Mac, Ctrl+A on other computers. */
const SELECT_ALL = 'ControlOrMeta+a';

const card = (page: Page) => page.getByLabel('Character information');

async function writeTwoLines(page: Page) {
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText('你好');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('谢谢');
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
}

async function expectBothLines(page: Page) {
  await expect(card(page)).toContainText('Words in this highlight');
  await expect(card(page).locator('.word .headword')).toHaveText(['你好', '谢谢']);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
});

test('looks up the whole script after select all', async ({ page }) => {
  await writeTwoLines(page);
  await page.keyboard.press(SELECT_ALL);
  await expectBothLines(page);
});

test('looks up every line of a highlight that crosses lines', async ({ page }) => {
  await writeTwoLines(page);
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+Home');
  await expectBothLines(page);
});

test('select all finds the script when the cursor is not in it', async ({ page }) => {
  await writeTwoLines(page);
  await page.getByRole('heading', { name: 'PinyinDocs' }).click();
  await page.keyboard.press(SELECT_ALL);
  await expectBothLines(page);
});

test('select all in the title selects only the title', async ({ page }) => {
  await writeTwoLines(page);
  const title = page.getByLabel('Script title');
  await title.click();
  await page.keyboard.press(SELECT_ALL);
  await page.keyboard.insertText('新');
  await expect(title).toHaveValue('新');
  await expect(card(page)).not.toContainText('Words in this highlight');
});

test('select all works in a shared script', async ({ page }) => {
  await writeTwoLines(page);
  await page.getByRole('button', { name: 'Share' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share this script' });
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.getByLabel('Link')).toHaveValue(/\/s\//);
  await page.goto(await dialog.getByLabel('Link').inputValue());
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
  await expect(page.locator('.editor-surface')).toContainText('谢谢');

  await page.keyboard.press(SELECT_ALL);
  await expectBothLines(page);
  expect(await page.evaluate(() => getSelection()!.toString())).not.toContain('PinyinDocs');
});
