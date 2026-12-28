import { expect, test } from '@playwright/test';

const heights = (all: Element[]) => all.map((el) => el.getBoundingClientRect().height);

test('on a wide screen all controls stand in the bar and are 44 px high', async ({ page }) => {
  await page.goto('/');
  const controls = page.locator('.topbar select, .topbar .menu-items button');
  await expect(controls).toHaveCount(6);
  expect(await controls.evaluateAll(heights)).toEqual([44, 44, 44, 44, 44, 44]);
  for (const name of ['New script', 'Rename', 'Share', 'Delete']) await expect(page.getByRole('button', { name })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More' })).toBeHidden();
});

for (const width of [440, 375, 320]) {
  test(`at ${width} px the bar is one row with a menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const more = page.getByRole('button', { name: 'More' });
    const remove = page.locator('.menu-items').getByRole('button', { name: 'Delete' });
    await expect(more).toBeVisible();
    await expect(remove).toBeHidden();
    const bar = (await page.locator('.topbar').boundingBox())!;
    expect(bar.height).toBeLessThan(70);
    expect(await page.locator('.topbar select, .menu-button').evaluateAll(heights)).toEqual([44, 44, 44]);
    const right = (await more.boundingBox())!;
    expect(right.x + right.width).toBeLessThanOrEqual(width - 8);

    await more.click();
    await expect(page.getByRole('button', { name: 'New script' })).toBeVisible();
    await page.locator('.title').click({ position: { x: 20, y: 20 } });
    await expect(remove).toBeHidden();

    await more.click();
    await page.keyboard.press('Escape');
    await expect(remove).toBeHidden();
    await expect(more).toBeFocused();

    await more.click();
    await remove.click();
    await expect(page.getByRole('dialog')).toContainText('Lesson 1 script');
    await expect(remove).toBeHidden();
  });
}

test('Rename selects the title, on a phone and on a wide screen', async ({ page }) => {
  await page.goto('/');
  const title = page.getByLabel('Script title');
  await page.getByRole('button', { name: 'Rename' }).click();
  await expect(title).toBeFocused();
  await page.keyboard.insertText('第一课');
  await expect(title).toHaveValue('第一课');

  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Rename' }).click();
  await expect(title).toBeFocused();
  await page.keyboard.insertText('第二课');
  await expect(title).toHaveValue('第二课');
  await expect(page.getByLabel('Choose script').locator('option')).toHaveText(['第二课']);
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
});

test('a long title does not push the buttons off the bar', async ({ page }) => {
  await page.setViewportSize({ width: 910, height: 700 });
  await page.goto('/');
  await page.getByLabel('Script title').fill('A very long title for a script about a visit to the bank');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(910);
});
