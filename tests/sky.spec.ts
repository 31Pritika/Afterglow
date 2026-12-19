import { test, expect, type Page } from '@playwright/test';
import { createAndOpen, PHONE, SHOTS } from './helpers';

// The Lantern Sky, seen by three browser contexts. The canvas reports what it actually drew
// (data-lit, data-risen, data-out, data-bright, data-sparks); the sr-only list mirrors the scene.
// Mira's phone asks for reduced motion, so the static path is covered too.

const MEMORIES: Record<string, string> = {
  Asha: 'Taught Dad to video call and he spent the first ten minutes filming the ceiling fan.',
  Ravi: 'Ran the Mumbai half marathon in the rain, right behind a man dressed as a banana.',
  Mira: 'Burnt the Diwali laddoos so badly that the smoke alarm joined the celebration.',
};

const sky = (page: Page) => page.getByTestId('sky');
const myId = (page: Page) => page.getByTestId('lantern').filter({ hasText: 'Your lantern' }).getAttribute('data-player');
/** The right-hand gutter of the page: empty sky at 390px. */
const tapSky = (page: Page) => page.mouse.click(382, 420);

test('lanterns gather, rise on submit, and the fake goes out', async ({ browser, baseURL }) => {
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
  for (const page of everyone) await expect(page.getByTestId('gather')).toBeVisible({ timeout: 5_000 });

  // ——— Gather: Ravi answers, and his lantern rises on everyone's screen ———
  await ravi.page.getByRole('textbox').fill(MEMORIES.Ravi);
  await ravi.page.getByRole('button', { name: 'Hand it over' }).click();
  for (const page of everyone) {
    await expect(page.locator(`[data-testid="lantern"][data-player="${ids.Ravi}"]`)).toHaveAttribute('data-risen', 'true', { timeout: 5_000 });
    await expect(sky(page)).toHaveAttribute('data-risen', ids.Ravi!, { timeout: 8_000 });
  }
  await host.waitForTimeout(1000);
  await host.screenshot({ path: `${SHOTS}/sky-390-gather-rising.png` });
  await mira.page.screenshot({ path: `${SHOTS}/sky-390-gather-reduced.png` });

  // A thread and a gust, as later phases will send them.
  await host.evaluate(([a, b]) => (window as any).__sky.emit({ type: 'thread', from: a, to: b }), [ids.Asha, ids.Ravi]);
  await host.waitForTimeout(1600);
  await host.screenshot({ path: `${SHOTS}/sky-390-thread.png` });

  for (const name of ['Asha', 'Mira']) {
    await players[name].getByRole('textbox').fill(MEMORIES[name]);
    await players[name].getByRole('button', { name: 'Hand it over' }).click();
  }

  // ——— Decoy: four small unlabelled lanterns ———
  for (const page of everyone) {
    await expect(page.getByTestId('decoy')).toBeVisible({ timeout: 15_000 });
    await expect(sky(page)).toHaveAttribute('data-decoys', '4');
  }
  await host.evaluate(() => (window as any).__sky.emit({ type: 'gust' }));
  await host.waitForTimeout(250);
  await host.screenshot({ path: `${SHOTS}/sky-390-gust.png` });
  await host.waitForTimeout(3000);
  await host.screenshot({ path: `${SHOTS}/sky-390-decoy.png` });

  const texts = (await host.getByTestId('entry').allTextContents()).map((t) => t.replace(/YOURS$/, '').trim());
  const fake = texts.find((t) => !Object.values(MEMORIES).includes(t))!;
  for (const page of everyone) {
    await page.getByTestId('entry').filter({ hasText: fake }).click();
    await page.getByRole('button', { name: 'This one never happened' }).click();
  }

  // ——— Reveal: the fake lantern gutters and goes out; the real ones brighten ———
  for (const page of everyone) await expect(page.getByTestId('reveal-stage')).toBeVisible({ timeout: 15_000 });
  await expect(sky(host)).toHaveAttribute('data-out', '');
  await host.waitForTimeout(2200);
  await host.screenshot({ path: `${SHOTS}/sky-390-reveal-flicker.png` });
  for (const page of everyone) {
    await expect(sky(page)).not.toHaveAttribute('data-out', '', { timeout: 6_000 });
    await expect(sky(page)).toHaveAttribute('data-bright', '3', { timeout: 6_000 });
  }
  await host.waitForTimeout(300);
  await host.screenshot({ path: `${SHOTS}/sky-390-reveal-smoke.png` });
  const out = await sky(host).getAttribute('data-out');
  expect(await sky(ravi.page).getAttribute('data-out')).toBe(out);
  await mira.page.screenshot({ path: `${SHOTS}/sky-390-reveal-reduced.png` });

  await Promise.all([hostCtx.close(), ravi.ctx.close(), mira.ctx.close()]);
});
