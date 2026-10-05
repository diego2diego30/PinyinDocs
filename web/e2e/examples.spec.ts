import { expect, test, type Page } from '@playwright/test';

const sentences = [
  { hanzi: '我是学生。', english: 'I am a student.' },
  { hanzi: '他是我的朋友。', english: 'He is my friend.' },
];

async function write(page: Page, text: string) {
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText(text);
  const status = page.getByRole('status');
  await expect(status).toHaveText('Saving…');
  await expect(status).toHaveText('Saved on this device');
}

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

test('shows generated sentences with pinyin and English, and sends the meaning to the server', async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route('**/api/examples', async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: { examples: sentences } });
  });

  await write(page, '我是学生');
  await highlight(page, 1, 1);
  await page.getByRole('button', { name: 'Show example sentences' }).click();

  const list = page.locator('.sentences li');
  await expect(list).toHaveCount(2);
  await expect(list.first().locator('.hanzi')).toHaveText('我是学生。');
  await expect(list.first().locator('.sentence-pinyin')).toHaveText('wǒ shì xué shēng');
  await expect(list.first().locator('.english')).toHaveText('I am a student.');
  await expect(page.locator('.examples')).toContainText('Written by an AI model');

  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ word: '是' });
  expect((bodies[0] as { meaning: string }).meaning).toContain('to be');
});

test('does not call the server until the button is pressed', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/examples', async (route) => {
    calls++;
    await route.fulfill({ json: { examples: sentences } });
  });
  await write(page, '我是学生');
  await highlight(page, 1, 1);
  await expect(page.getByRole('button', { name: 'Show example sentences' })).toBeVisible();
  expect(calls).toBe(0);
});

test('shows saved sentences after a reload without asking the server again', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/examples', async (route) => {
    calls++;
    await route.fulfill({ json: { examples: sentences } });
  });

  await write(page, '我是学生');
  await highlight(page, 1, 1);
  await page.getByRole('button', { name: 'Show example sentences' }).click();
  await expect(page.locator('.sentences li')).toHaveCount(2);

  await page.reload();
  await expect(page.getByText('Loading dictionary')).toHaveCount(0);
  await page.locator('.editor-surface').click();
  await highlight(page, 1, 1);
  await expect(page.locator('.sentences li')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Show example sentences' })).toHaveCount(0);
  expect(calls).toBe(1);
});

test('shows the server message and lets the learner try again', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/examples', async (route) => {
    calls++;
    if (calls === 1) await route.fulfill({ status: 503, json: { error: 'Example sentences are not set up on this server.' } });
    else await route.fulfill({ json: { examples: sentences } });
  });

  await write(page, '我是学生');
  await highlight(page, 1, 1);
  await page.getByRole('button', { name: 'Show example sentences' }).click();
  await expect(page.getByRole('alert')).toHaveText('Example sentences are not set up on this server.');

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.sentences li')).toHaveCount(2);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('explains a network failure', async ({ page }) => {
  await page.route('**/api/examples', (route) => route.abort('connectionrefused'));
  await write(page, '我是学生');
  await highlight(page, 1, 1);
  await page.getByRole('button', { name: 'Show example sentences' }).click();
  await expect(page.getByRole('alert')).toContainText('Could not reach the server');
});

test('does not offer sentences for text that is not a Chinese word', async ({ page }) => {
  await write(page, '我是学生');
  await highlight(page, 0, 4);
  await expect(page.locator('.word').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show example sentences' })).toHaveCount(0);
});
