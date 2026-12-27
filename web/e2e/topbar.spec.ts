import { expect, test } from '@playwright/test';

for (const width of [1280, 390]) {
  test(`the top bar controls are all 44 px high at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const controls = page.locator('.topbar button, .topbar select');
    await expect(controls).toHaveCount(4);
    const heights = await controls.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height));
    expect(heights).toEqual([44, 44, 44, 44]);
  });
}
