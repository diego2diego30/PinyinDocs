import { expect, test, type Browser, type Page } from '@playwright/test';

async function write(page: Page, text: string) {
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText(text);
  const status = page.getByRole('status');
  await expect(status).toHaveText('Saving…');
  await expect(status).toHaveText('Saved on this device');
}

/** Selects `count` characters of the first paragraph, as if the reader had dragged across them. */
async function selectInFirstParagraph(page: Page, offset: number, count: number) {
  await page.locator('.editor-surface p').first().evaluate(
    (paragraph, [from, length]) => {
      const text = paragraph.firstChild!;
      getSelection()!.setBaseAndExtent(text, from, text, from + length);
    },
    [offset, count],
  );
}

const shareButton = (page: Page) => page.getByRole('button', { name: /^(Share|Shared)$/ });

async function openDialog(page: Page) {
  await shareButton(page).click();
  const dialog = page.getByRole('dialog', { name: 'Share this script' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Another person: a new browser profile with its own, empty storage. */
async function anotherPerson(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL });
  return { context, page: await context.newPage() };
}

async function createLink(page: Page) {
  const dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Create link' }).click();
  const link = dialog.getByLabel('Link');
  await expect(link).toHaveValue(/\/s\/[A-Za-z0-9_-]{22}$/);
  return { dialog, url: await link.inputValue() };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.editor-surface')).toBeVisible();
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
});

test('shares a script that another person can read, look up and copy, but not change', async ({ page, browser, baseURL }) => {
  await page.getByLabel('Script title').fill('第一课');
  await write(page, '我是学生');
  const { dialog, url } = await createLink(page);
  await expect(dialog).toContainText('The shared copy is up to date.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(shareButton(page)).toHaveText('Shared');

  const { context, page: reader } = await anotherPerson(browser, baseURL);
  await reader.goto(url);
  await expect(reader.getByRole('heading', { name: '第一课' })).toBeVisible();
  const surface = reader.locator('.editor-surface');
  await expect(surface).toContainText('我是学生');
  await expect(reader.getByText('Loading dictionary')).toHaveCount(0);

  // Read only: typing changes nothing.
  await expect(surface).toHaveAttribute('contenteditable', 'false');
  await surface.click();
  await reader.keyboard.insertText('不应该出现');
  await expect(surface).not.toContainText('不应该出现');

  // The reader can still look up characters.
  await selectInFirstParagraph(reader, 1, 1);
  await expect(reader.locator('.headword.large')).toHaveText('是');
  await expect(reader.locator('.syllables').first()).toHaveText('shì');

  // The reader can keep a copy of their own.
  await reader.getByRole('button', { name: 'Copy to my scripts' }).click();
  await expect(reader.locator('.editor-surface')).toContainText('我是学生');
  await expect(reader.getByLabel('Script title')).toHaveValue('第一课');
  await expect(reader).toHaveURL(/\/$/);
  await expect(shareButton(reader)).toHaveText('Share');

  await context.close();
});

test('keeps the link after a reload and shows it again', async ({ page }) => {
  await write(page, '你好');
  const { dialog, url } = await createLink(page);
  await dialog.getByRole('button', { name: 'Close' }).click();

  await page.reload();
  await expect(shareButton(page)).toHaveText('Shared');
  await shareButton(page).click();
  await expect(page.getByLabel('Link')).toHaveValue(url);
});

test('shows when there are changes that are not shared, and updates the shared copy', async ({ page, browser, baseURL }) => {
  await write(page, '你好');
  const { dialog, url } = await createLink(page);
  await dialog.getByRole('button', { name: 'Close' }).click();

  await write(page, '谢谢');
  await shareButton(page).click();
  await expect(page.getByRole('dialog')).toContainText('You have changes that are not shared yet.');

  const { context, page: reader } = await anotherPerson(browser, baseURL);
  await reader.goto(url);
  await expect(reader.locator('.editor-surface')).toContainText('你好');
  await expect(reader.locator('.editor-surface')).not.toContainText('谢谢');

  await page.getByRole('button', { name: 'Update shared copy' }).click();
  await expect(page.getByRole('dialog')).toContainText('The shared copy is up to date.');
  await expect(page.getByRole('button', { name: 'Update shared copy' })).toBeDisabled();

  await reader.reload();
  await expect(reader.locator('.editor-surface')).toContainText('你好谢谢');
  await context.close();
});

test('stops sharing so the link no longer works', async ({ page, browser, baseURL }) => {
  await write(page, '你好');
  const { dialog, url } = await createLink(page);

  await dialog.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(dialog.getByRole('alertdialog')).toContainText('The link will stop working for everyone.');
  await dialog.getByRole('button', { name: 'Yes, stop sharing' }).click();
  await expect(dialog.getByRole('button', { name: 'Create link' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(shareButton(page)).toHaveText('Share');

  const { context, page: reader } = await anotherPerson(browser, baseURL);
  await reader.goto(url);
  await expect(reader.getByRole('alert')).toContainText('does not exist or is no longer shared');
  await expect(reader.locator('.editor-surface')).toHaveCount(0);
  await context.close();
});

test('lets the owner change their mind before stopping', async ({ page }) => {
  await write(page, '你好');
  const { dialog } = await createLink(page);
  await dialog.getByRole('button', { name: 'Stop sharing' }).click();
  await dialog.getByRole('button', { name: 'Keep sharing' }).click();
  await expect(dialog.getByLabel('Link')).toBeVisible();
  await expect(dialog.getByRole('alertdialog')).toHaveCount(0);
});

test('offers a new link when the old one no longer works on the server', async ({ page }) => {
  await write(page, '你好');
  const { dialog, url } = await createLink(page);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await write(page, '谢谢');

  await page.route('**/api/shares/*', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 404, json: { error: 'This shared script does not exist or is no longer shared.' } })
      : route.continue(),
  );
  await shareButton(page).click();
  await page.getByRole('button', { name: 'Update shared copy' }).click();
  await expect(page.getByRole('dialog')).toContainText('This link no longer works');

  await page.getByRole('button', { name: 'Create a new link' }).click();
  const link = page.getByLabel('Link');
  await expect(link).toHaveValue(/\/s\/[A-Za-z0-9_-]{22}$/);
  expect(await link.inputValue()).not.toBe(url);
});

test('shows a message and keeps the script when the server cannot be reached', async ({ page }) => {
  await write(page, '你好');
  await page.route('**/api/shares', (route) => route.abort('connectionrefused'));
  const dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Could not reach the server');
  await expect(dialog.getByRole('button', { name: 'Create link' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.editor-surface')).toContainText('你好');
  await expect(shareButton(page)).toHaveText('Share');
});

test('closes the dialog with the Escape key', async ({ page }) => {
  const dialog = await openDialog(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('shows a clear message for a link that does not exist', async ({ page }) => {
  await page.goto('/s/aaaaaaaaaaaaaaaaaaaaaa');
  await expect(page.getByRole('alert')).toContainText('does not exist or is no longer shared');
  await expect(page.getByRole('link', { name: 'Open PinyinDocs' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('asks search engines not to list a shared script', async ({ page, browser, baseURL }) => {
  await write(page, '你好');
  const { url } = await createLink(page);
  const { context, page: reader } = await anotherPerson(browser, baseURL);
  await reader.goto(url);
  await expect(reader.locator('.editor-surface')).toBeVisible();
  await expect(reader.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(reader.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  await context.close();
});

test('shows an error and a retry button when the shared script cannot be loaded', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/shares/*', (route) => (++calls === 1 ? route.abort('connectionrefused') : route.continue()));
  await page.goto('/s/aaaaaaaaaaaaaaaaaaaaaa');
  await expect(page.getByRole('alert')).toContainText('Could not reach the server');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toContainText('does not exist or is no longer shared');
});
