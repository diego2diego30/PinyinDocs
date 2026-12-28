import { devices, expect, test, type Page } from '@playwright/test';

const panel = (page: Page) => page.getByLabel('Character information');
const editor = (page: Page) => page.locator('.editor-surface');
const language = (page: Page) => page.getByLabel('Language');
const saved = (page: Page) => expect(page.getByRole('status')).toHaveText('Saved on this device');

async function write(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.insertText(text);
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await saved(page);
}

async function selectWord(page: Page, characters: number) {
  await page.keyboard.press('Home');
  for (let i = 0; i < characters; i++) await page.keyboard.press('Shift+ArrowRight');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
});

test('looks up Italian after a change of language, and keeps the choice', async ({ page }) => {
  await language(page).selectOption('it');
  await saved(page);
  await write(page, 'vado a casa');
  await selectWord(page, 4);
  await expect(panel(page)).toContainText('andare');
  await expect(panel(page)).toContainText('to go');
  await expect(panel(page)).toContainText('/anˈda.re/');
  await expect(panel(page)).toContainText('Wiktionary');

  await page.reload();
  await expect(language(page)).toHaveValue('it');
  await expect(editor(page)).toContainText('vado a casa');
  await expect(page.locator('.page')).toHaveAttribute('lang', 'it');
});

test('each script keeps its own language', async ({ page }) => {
  await write(page, '银行');
  await page.getByRole('button', { name: 'New script' }).click();
  await expect(page.getByLabel('Script title')).toHaveValue('Untitled script');
  await language(page).selectOption('it');
  await saved(page);
  await write(page, 'casa');
  await selectWord(page, 4);
  await expect(panel(page)).toContainText('house');

  await page.getByLabel('Choose script').selectOption({ label: 'Lesson 1 script' });
  await expect(language(page)).toHaveValue('zh');
  await editor(page).click();
  await selectWord(page, 2);
  await expect(panel(page).locator('.syllables').first()).toContainText('yín');
});

test('the same highlight gets a new answer when the language changes', async ({ page }) => {
  await write(page, 'casa');
  await selectWord(page, 4);
  await expect(panel(page)).toContainText('no Chinese characters');
  await language(page).selectOption('it');
  await expect(panel(page)).toContainText('house');
});

test.describe('phone', () => {
  const { defaultBrowserType: _unused, ...phone } = devices['iPhone 13'];
  test.use(phone);

  test('the top bar holds the language menu in one row with the other controls', async ({ page }) => {
    const box = async (name: string) => (await page.getByLabel(name, { exact: true }).boundingBox())!;
    const [script, lang, more] = [await box('Choose script'), await box('Language'), await box('More')];
    expect(lang.y).toBe(script.y);
    expect(more.y).toBe(script.y);
    expect(lang.x).toBeGreaterThanOrEqual(script.x + script.width);
    expect(more.x).toBeGreaterThanOrEqual(lang.x + lang.width);
    expect(more.x + more.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
});

test('looks up French, and changes between Italian and French', async ({ page }) => {
  await language(page).selectOption('fr');
  await saved(page);
  await write(page, 'maison');
  await selectWord(page, 6);
  await expect(panel(page)).toContainText('house');
  await expect(panel(page)).toContainText('/mɛ.zɔ̃/');
  await expect(page.locator('.page')).toHaveAttribute('lang', 'fr');
  await expect(panel(page).getByRole('link', { name: 'other sources' })).toHaveAttribute('href', '/dict/LICENSE-french.txt');

  await language(page).selectOption('it');
  await expect(panel(page)).toContainText('This word is not in the dictionary.');
  await language(page).selectOption('fr');
  await expect(panel(page)).toContainText('house');
});

test('downloads only the dictionary of the chosen language', async ({ context }) => {
  // A new page in a new context has nothing saved.
  const page = await (await context.browser()!.newContext()).newPage();
  const files: string[] = [];
  page.on('request', (r) => r.url().includes('/dict/') && files.push(new URL(r.url()).pathname));
  await page.goto('http://localhost:4173/');
  await expect(panel(page)).toContainText('Highlight Chinese text in the editor');
  expect(files).toEqual(['/dict/cedict.txt']);
  await language(page).selectOption('fr');
  await expect(panel(page)).toContainText('Highlight French text in the editor');
  expect(files).toEqual(['/dict/cedict.txt', '/dict/french.txt']);
});
