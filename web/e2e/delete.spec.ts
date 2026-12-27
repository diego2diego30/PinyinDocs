import { expect, test, type Page } from '@playwright/test';

const title = (page: Page) => page.getByLabel('Script title');
const scripts = (page: Page) => page.getByLabel('Choose script').locator('option');
const dialog = (page: Page) => page.getByRole('dialog');

async function rename(page: Page, name: string) {
  await title(page).fill(name);
  await expect(page.getByRole('status')).toHaveText('Saving…');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await rename(page, '第一课');
});

test('deletes only the open script and opens the next one', async ({ page }) => {
  await page.getByRole('button', { name: 'New script' }).click();
  await expect(scripts(page)).toHaveCount(2);
  // Delete while a change still waits to be saved.
  await title(page).fill('第二课');
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(dialog(page)).toContainText('第二课');
  await dialog(page).getByRole('button', { name: 'Delete script' }).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(title(page)).toHaveValue('第一课');
  await page.waitForTimeout(700);
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.reload();
  await expect(scripts(page)).toHaveText(['第一课']);
});

test('keeps the script after Cancel', async ({ page }) => {
  await page.getByRole('button', { name: 'Delete' }).click();
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await page.reload();
  await expect(scripts(page)).toHaveText(['第一课']);
});

test('gives an empty script after the last one is deleted', async ({ page }) => {
  await page.getByRole('button', { name: 'Delete' }).click();
  await dialog(page).getByRole('button', { name: 'Delete script' }).click();
  await expect(title(page)).toHaveValue('Untitled script');
  await expect(scripts(page)).toHaveCount(1);
});

test('stops the shared link, and keeps the script when that fails', async ({ page }) => {
  await page.getByRole('button', { name: 'Share' }).click();
  await dialog(page).getByRole('button', { name: 'Create link' }).click();
  await expect(dialog(page).getByLabel('Link')).toHaveValue(/\/s\//);
  const link = await dialog(page).getByLabel('Link').inputValue();
  await dialog(page).getByRole('button', { name: 'Close' }).click();

  await page.route('**/api/shares/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(dialog(page)).toContainText('shared link will also stop');
  await dialog(page).getByRole('button', { name: 'Delete script' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('The script was not deleted.');

  await page.unroute('**/api/shares/**');
  await dialog(page).getByRole('button', { name: 'Delete script' }).click();
  await expect(title(page)).toHaveValue('Untitled script');
  await page.goto(link);
  await expect(page.getByRole('alert')).toBeVisible();
});
