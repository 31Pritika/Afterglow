import { test, expect, type Page } from '@playwright/test';

const SHOTS = 'tests/screenshots';
const FAMILY = "New Year's Eve with my family, 4 of us in 3 cities, about 40 minutes";
const INPUT = 'Describe the moment you want to experience';

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900); // let the entrance finish
}

for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`landing renders at ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Far apart this New Year’s?');
    await expect(page.getByText('a short game you play on your phones')).toBeVisible();
    await expect(page.locator('figure canvas')).toBeVisible(); // the live sky preview
    await expect(page.getByLabel(INPUT)).toBeVisible();
    await settle(page);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    if (size.width >= 1024) {
      // the figure sits beside the copy, and the textarea is autofocused on desktop
      const h1 = await page.getByRole('heading', { level: 1 }).boundingBox();
      const fig = await page.locator('figure').boundingBox();
      expect(fig!.x).toBeGreaterThan(h1!.x + h1!.width - 1);
      await expect(page.getByLabel(INPUT)).toBeFocused();
    }

    await page.screenshot({ path: `${SHOTS}/landing-${size.width}.png` });
    await page.locator('#how').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}/landing-${size.width}-how.png` });
    await page.screenshot({ path: `${SHOTS}/landing-${size.width}-full.png`, fullPage: true });
  });
}

test('an example row fills the textarea and the button navigates to /create', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Create the experience' });
  const input = page.getByLabel(INPUT);

  await expect(button).toBeDisabled();
  await page.getByRole('button', { name: "Family across cities, New Year's Eve" }).click();
  await expect(input).toHaveValue(FAMILY);
  await expect(input).toBeFocused();
  await expect(button).toBeEnabled();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/landing-390-filled.png` });

  await button.click();
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.getByTestId('create-prompt')).toHaveText(FAMILY);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/create-390.png` });
});

test('Ctrl+Enter submits', async ({ page }) => {
  await page.goto('/');
  const input = page.getByLabel(INPUT);
  await input.fill('A snowy evening with my brothers');
  await input.press('Control+Enter');
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.getByTestId('create-prompt')).toHaveText('A snowy evening with my brothers');
});

test('/create without a prompt returns home; /health still exists', async ({ page }) => {
  await page.goto('/create');
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/health');
  await expect(page.getByTestId('health')).toBeVisible();
});
