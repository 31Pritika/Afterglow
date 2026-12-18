import { expect, type Browser, type Page } from '@playwright/test';

export const SHOTS = 'tests/screenshots';
export const PHONE = { width: 390, height: 844 };

/** Host types the sentence, gets the (offline) experience and opens a room. */
export async function createAndOpen(page: Page, host: string) {
  await page.goto('/');
  await page.getByLabel('Describe the moment you want to experience').fill(
    "New Year's Eve with my family, 4 of us in 3 cities, 40 minutes",
  );
  await page.getByRole('button', { name: 'Create the experience' }).click();
  await page.getByRole('button', { name: 'Write our experience' }).click({ timeout: 15_000 });
  await expect(page.getByTestId('reveal')).toBeVisible({ timeout: 20_000 });
  await page.getByPlaceholder('What should everyone call you?').fill(host);
  await page.getByRole('button', { name: 'Open the room' }).click();
  await expect(page.getByTestId('host-lobby')).toBeVisible({ timeout: 10_000 });
}

/** A guest opens the invite link, joins by name and sits through the role reveal. */
export async function joinAs(browser: Browser, baseURL: string | undefined, code: string, name: string) {
  const ctx = await browser.newContext({ viewport: PHONE, baseURL });
  const page = await ctx.newPage();
  await page.goto(`/r/${code}`);
  await page.getByPlaceholder('What should everyone call you?').fill(name);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByTestId('guest-lobby')).toBeVisible({ timeout: 15_000 });
  return { ctx, page };
}
