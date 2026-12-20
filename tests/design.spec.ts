import { test, expect, type Page } from '@playwright/test';
import { PHONE, SHOTS } from './helpers';

// Phase 8 visual identity: day pages, the day → night dusk, a question, a reveal and the keepsake,
// captured at 1440px (host) and 390px (guest). The backend is offline (fallback content).
const DESKTOP = { width: 1440, height: 900 };

async function dimming(page: Page) {
  await expect(page.getByTestId('dusk')).toHaveAttribute('data-state', 'dimming', { timeout: 10_000 });
  await page.waitForTimeout(300); // about half way through the dim
}

test('landing, at 1440 and 390', async ({ browser, baseURL }) => {
  for (const [size, w] of [[DESKTOP, 1440], [PHONE, 390]] as const) {
    const ctx = await browser.newContext({ viewport: size, baseURL });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.getByTestId('dusk-scene')).toBeVisible();
    await page.waitForTimeout(3200); // windows flicker on, lanterns on their way up
    await page.screenshot({ path: `${SHOTS}/design-${w}-landing.png` });
    await page.screenshot({ path: `${SHOTS}/design-${w}-landing-full.png`, fullPage: true });
    await ctx.close();
  }
});

test('day to night, at 1440 and 390', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const hostCtx = await browser.newContext({ viewport: DESKTOP, baseURL });
  const host = await hostCtx.newPage();

  // Daylight: create, then open the room
  await host.goto('/');
  await host.getByLabel('Describe the moment you want to experience').fill("New Year's Eve with my family, 4 of us in 3 cities, 40 minutes");
  await host.getByRole('button', { name: 'Create the experience' }).click();
  await host.getByRole('button', { name: 'Write our experience' }).click({ timeout: 15_000 });
  await expect(host.getByTestId('reveal')).toBeVisible({ timeout: 20_000 });
  await host.waitForTimeout(900);
  await host.screenshot({ path: `${SHOTS}/design-1440-create-reveal.png` });
  await host.getByPlaceholder('What should everyone call you?').fill('Asha');
  await host.getByRole('button', { name: 'Open the room' }).click();

  // The dusk: daylight dims to night, then the lanterns light
  await dimming(host);
  await host.screenshot({ path: `${SHOTS}/design-1440-dusk.png` });
  await expect(host.getByTestId('dusk')).toHaveCount(0, { timeout: 5_000 });
  await expect(host.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(host.getByTestId('host-lobby')).toBeVisible();
  await host.waitForTimeout(900);
  await host.screenshot({ path: `${SHOTS}/design-1440-lobby.png` });
  const code = (await host.getByTestId('room-code').textContent())!.trim();

  // A guest: the invitation is daylight; joining dims it
  const guestCtx = await browser.newContext({ viewport: PHONE, baseURL });
  const guest = await guestCtx.newPage();
  await guest.goto(`/r/${code}`);
  await expect(guest.locator('html')).toHaveAttribute('data-theme', 'day');
  await expect(guest.getByTestId('join')).toBeVisible();
  await guest.waitForTimeout(700);
  await guest.screenshot({ path: `${SHOTS}/design-390-join.png` });
  await guest.getByPlaceholder('What should everyone call you?').fill('Ravi');
  await guest.getByRole('button', { name: 'Join' }).click();
  await dimming(guest);
  await guest.screenshot({ path: `${SHOTS}/design-390-dusk.png` });
  await expect(guest.getByTestId('guest-lobby')).toBeVisible({ timeout: 10_000 });
  await expect(guest.getByTestId('dusk')).toHaveCount(0, { timeout: 5_000 });
  await guest.waitForTimeout(900);
  await guest.screenshot({ path: `${SHOTS}/design-390-lobby.png` });

  // A question
  await host.getByRole('button', { name: 'Begin' }).click();
  for (const page of [host, guest]) await expect(page.getByText('Question 1 of 4')).toBeVisible({ timeout: 8_000 });
  await host.waitForTimeout(900);
  await host.screenshot({ path: `${SHOTS}/design-1440-question.png` });
  await guest.getByTestId('choice').nth(1).click();
  await expect(guest.getByText('Question 2 of 4')).toBeVisible();
  await guest.getByTestId('choice').nth(0).hover();
  await guest.waitForTimeout(900);
  await guest.screenshot({ path: `${SHOTS}/design-390-question.png` });
  for (const [page, from] of [[host, 0], [guest, 1]] as const) {
    for (let q = from; q < 4; q++) {
      await expect(page.getByText(`Question ${q + 1} of 4`)).toBeVisible();
      await page.getByTestId('choice').nth(q % 2).click();
    }
  }

  // Personal, then skip the guesses
  for (const page of [host, guest]) {
    await expect(page.getByTestId('personal')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('personal').getByTestId('choice').first().click();
    await expect(page.getByTestId('predict')).toBeVisible({ timeout: 8_000 });
  }
  await guest.waitForTimeout(500);
  await guest.screenshot({ path: `${SHOTS}/design-390-predict.png` });
  for (const page of [host, guest]) await page.getByRole('button', { name: 'Skip' }).click();

  // A reveal
  for (const page of [host, guest]) await expect(page.getByTestId('reveal-reading')).toBeVisible({ timeout: 20_000 });
  await host.waitForTimeout(6500); // past the burst, the reading and the guesses
  await host.screenshot({ path: `${SHOTS}/design-1440-reveal.png` });
  await guest.screenshot({ path: `${SHOTS}/design-390-reveal.png` });
  for (let i = 0; i < 2; i++) {
    if (i > 0) await expect(host.getByTestId('reveal-reading')).toBeVisible({ timeout: 20_000 });
    await host.getByRole('button', { name: 'Say it out loud →' }).click({ timeout: 15_000 });
    await expect(host.getByTestId('talk-quiet')).toBeVisible({ timeout: 10_000 });
    if (i === 0) {
      await host.waitForTimeout(500);
      await host.screenshot({ path: `${SHOTS}/design-1440-talk.png` });
    }
    await host.getByRole('button', { name: i === 0 ? 'Next lantern' : 'On to the promises' }).click();
  }

  // Promises, then the finale and the keepsake
  for (const page of [host, guest]) {
    await expect(page.getByTestId('glow')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('promise').first().click();
    await page.getByRole('button', { name: 'Promise it' }).click();
  }
  for (const page of [host, guest]) await expect(page.getByTestId('finale')).toBeVisible({ timeout: 15_000 });
  const settled = (page: Page) =>
    expect.poll(() => page.getByTestId('keepsake').evaluate((el) => getComputedStyle(el.parentElement!).opacity), { timeout: 20_000 }).toBe('1');
  await settled(host);
  await settled(guest);
  await host.screenshot({ path: `${SHOTS}/design-1440-finale.png` });
  await host.getByTestId('keepsake').screenshot({ path: `${SHOTS}/design-1440-keepsake.png` });
  await guest.getByTestId('keepsake').screenshot({ path: `${SHOTS}/design-390-keepsake.png` });

  // The keepsake page, in daylight
  for (const [size, w] of [[DESKTOP, 1440], [PHONE, 390]] as const) {
    const ctx = await browser.newContext({ viewport: size, baseURL });
    const page = await ctx.newPage();
    await page.goto(`/k/${code}`);
    await expect(page.getByTestId('keepsake')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}/design-${w}-keepsake-page.png`, fullPage: true });
    await ctx.close();
  }
  await Promise.all([hostCtx.close(), guestCtx.close()]);
});
