import { expect, test } from '@playwright/test';

test('works in a folder with no server, and offline', async ({ page, context }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!new URL(r.url()).pathname.startsWith('/pinyindocs-site/')) outside.push(r.url());
  });

  await page.goto('./');
  await page.locator('.editor-surface').click();
  await page.keyboard.insertText('他去银行了');
  const status = page.getByRole('status');
  await expect(status).toHaveText('Saving…');
  await expect(status).toHaveText('Saved on this device');

  const lookUp = async () => {
    await page.locator('.editor-surface').click();
    await page.keyboard.press('Home');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(page.locator('.syllables').first()).toHaveText('háng');
  };
  await lookUp();
  await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
  await expect(page.getByText('Example sentences')).toHaveCount(0);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.editor-surface')).toContainText('他去银行了');
  await lookUp();
  expect(outside).toEqual([]);
});
