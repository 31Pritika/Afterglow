import { test, expect, type Page } from '@playwright/test';
import { createAndOpen, PHONE, SHOTS } from './helpers';

// The Lantern Sky, seen by three browser contexts. The canvas reports what it actually drew
// (data-lit, data-risen, data-sparks, data-gusts); the sr-only list mirrors the scene.
// Mira's phone asks for reduced motion, so the static path is covered too.

const sky = (page: Page) => page.getByTestId('sky');
const myId = (page: Page) => page.getByTestId('lantern').filter({ hasText: 'Your lantern' }).getAttribute('data-player');
/** The right-hand gutter of the page: empty sky at 390px. */
const tapSky = (page: Page) => page.mouse.click(382, 420);

test('lanterns gather, spark, and climb one step per answer', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const hostCtx = await browser.newContext({ viewport: PHONE, baseURL });
  const host = await hostCtx.newPage();
  await createAndOpen(host, 'Asha');
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  await expect(sky(host)).toHaveAttribute('data-lit', '1');

  const join = async (name: string, reducedMotion: 'reduce' | 'no-preference' = 'no-preference') => {
    const ctx = await browser.newContext({ viewport: PHONE, baseURL, reducedMotion });
    const page = await ctx.newPage();
    await page.goto(`/r/${code}`);
    await page.getByPlaceholder('What should everyone call you?').fill(name);
    await page.getByRole('button', { name: 'Join' }).click();
    await expect(page.getByTestId('guest-lobby')).toBeVisible({ timeout: 15_000 });
    return { ctx, page };
  };
  const ravi = await join('Ravi');
  await expect(sky(host)).toHaveAttribute('data-lit', '2', { timeout: 5_000 });
  await host.waitForTimeout(700); // mid-bloom
  await host.screenshot({ path: `${SHOTS}/sky-390-lobby-bloom.png` });
  const mira = await join('Mira', 'reduce');
  const players: Record<string, Page> = { Asha: host, Ravi: ravi.page, Mira: mira.page };
  const everyone = Object.values(players);

  // ——— Lobby: three lanterns on the horizon, on every screen ———
  for (const page of everyone) {
    await expect(sky(page)).toHaveAttribute('data-lit', '3', { timeout: 5_000 });
    await expect(page.getByTestId('lantern')).toHaveCount(3);
    await expect(page.locator('[data-testid="lantern"][data-risen="true"]')).toHaveCount(0);
    await expect(sky(page)).toHaveAttribute('data-risen', '');
  }
  const ids = { Asha: await myId(host), Ravi: await myId(ravi.page), Mira: await myId(mira.page) };
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/sky-390-lobby.png` });
  await ravi.page.screenshot({ path: `${SHOTS}/sky-390-lobby-guest.png` });

  // ——— Sparks: a tap on empty sky reaches everyone, at most one a second ———
  await tapSky(ravi.page);
  await tapSky(ravi.page); // too soon: held back
  await expect(sky(ravi.page)).toHaveAttribute('data-sparks', '1');
  await ravi.page.waitForTimeout(350);
  await ravi.page.screenshot({ path: `${SHOTS}/sky-390-spark.png` });
  await expect(sky(host)).toHaveAttribute('data-sparks', '1', { timeout: 5_000 });
  await expect(sky(mira.page)).toHaveAttribute('data-sparks', '1', { timeout: 5_000 });
  await host.getByRole('button', { name: 'Copy invite link' }).click(); // buttons never spark
  await host.waitForTimeout(1200);
  await expect(sky(ravi.page)).toHaveAttribute('data-sparks', '1');

  await host.getByRole('button', { name: 'Begin' }).click();
  for (const page of everyone) await expect(page.getByTestId('questions')).toBeVisible({ timeout: 5_000 });

  // ——— Questions: each answer lifts Ravi's lantern a step; four puts it high, on every screen ———
  const answer = async (page: Page, q: number) => {
    await expect(page.getByText(`QUESTION ${q + 1} OF 4`)).toBeVisible();
    await page.getByTestId('choice').first().click();
  };
  const risen = (page: Page, id: string) => page.locator(`[data-testid="lantern"][data-player="${id}"]`).getAttribute('data-risen');
  await answer(ravi.page, 0);
  await answer(ravi.page, 1);
  expect(await risen(host, ids.Ravi!)).toBe('false'); // halfway up, not yet high
  await host.waitForTimeout(1800);
  await host.screenshot({ path: `${SHOTS}/sky-390-questions-halfway.png` });
  await answer(ravi.page, 2);
  await answer(ravi.page, 3);
  for (const page of everyone) {
    await expect(page.locator(`[data-testid="lantern"][data-player="${ids.Ravi}"]`)).toHaveAttribute('data-risen', 'true', { timeout: 5_000 });
    await expect(sky(page)).toHaveAttribute('data-risen', ids.Ravi!, { timeout: 8_000 });
  }
  await host.waitForTimeout(1000);
  await host.screenshot({ path: `${SHOTS}/sky-390-questions-rising.png` });
  await mira.page.screenshot({ path: `${SHOTS}/sky-390-questions-reduced.png` });

  // A thread and a gust, as other screens send them.
  await host.evaluate(([a, b]) => (window as any).__sky.emit({ type: 'thread', from: a, to: b }), [ids.Asha, ids.Ravi]);
  await host.waitForTimeout(1600);
  await host.screenshot({ path: `${SHOTS}/sky-390-thread.png` });
  await host.evaluate(() => (window as any).__sky.emit({ type: 'gust' }));
  await expect(sky(host)).toHaveAttribute('data-gusts', '1');

  await Promise.all([hostCtx.close(), ravi.ctx.close(), mira.ctx.close()]);
});
