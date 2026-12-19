import { readFileSync, writeFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { createAndOpen, joinAs, PHONE, SHOTS } from './helpers';

// Three browser contexts = host + two guests. Backend is offline (AI_FORCE_FALLBACK=1), so the
// decoy comes from the fallback pool and the chronicle from the template: both use real entries.

const MEMORIES: Record<string, string> = {
  Asha: 'Taught Dad to video call and he spent the first ten minutes filming the ceiling fan.',
  Ravi: 'Ran the Mumbai half marathon in the rain, right behind a man dressed as a banana.',
  Mira: 'Burnt the Diwali laddoos so badly that the smoke alarm joined the celebration.',
};

const TWIST: Record<string, string> = {
  Asha: 'It was the year we learned to be patient with each other.',
  Ravi: 'We all kept running, even when it rained.',
  Mira: 'Smoke means something was cooking, and we were all there for it.',
};
const GIFTS: Record<string, string> = {
  Asha: 'In 2027 you will finally beat Dad at chess, and he will demand a rematch.',
  Ravi: 'Next year the banana will be behind YOU at the finish line.',
  Mira: 'Your laddoos will be perfect, and the smoke alarm will feel left out.',
};

/** Write into the open form; only earlier answers see the waiting view. */
async function answer(page: Page, text: string, last = false, button = 'Hand it over') {
  await page.getByRole('textbox').fill(text);
  await page.getByRole('button', { name: button }).click();
  if (!last) await expect(page.getByText(`“${text}”`)).toBeVisible();
}

/** A desktop screenshot of the same moment, then back to the phone. */
async function wide(page: Page, path: string, fullPage = false) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path, fullPage });
  await page.setViewportSize(PHONE);
  await page.waitForTimeout(300);
}

/** The last player's answer closes the stage, so only earlier ones see the waiting view. */
async function gather(page: Page, name: string, last = false) {
  await page.getByRole('textbox').fill(MEMORIES[name]);
  await page.getByRole('button', { name: 'Hand it over' }).click();
  if (!last) await expect(page.getByTestId('gather-waiting')).toBeVisible();
}

async function vote(page: Page, text: string, last = false) {
  await page.getByTestId('entry').filter({ hasText: text }).click();
  await page.getByRole('button', { name: 'This one never happened' }).click();
  if (!last) await expect(page.getByTestId('decoy-waiting')).toBeVisible();
}

test('three players play the whole experience, from the landing page to the keepsake', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const hostCtx = await browser.newContext({ viewport: PHONE, baseURL });
  const host = await hostCtx.newPage();
  await createAndOpen(host, 'Asha');
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  const ravi = await joinAs(browser, baseURL, code, 'Ravi');
  const mira = await joinAs(browser, baseURL, code, 'Mira');
  const players: Record<string, Page> = { Asha: host, Ravi: ravi.page, Mira: mira.page };
  const everyone = Object.values(players);

  await expect(host.getByTestId('player')).toHaveCount(3, { timeout: 5_000 });
  await host.getByRole('button', { name: 'Begin' }).click();

  // ——— Gather ———
  for (const page of everyone) {
    await expect(page.getByTestId('gather')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('STAGE 1 OF 4')).toBeVisible();
  }
  await expect(host.getByRole('textbox')).toHaveAttribute('placeholder', /candlelight/);
  await gather(players.Ravi, 'Ravi');

  // Others see Ravi's name light up, never his words.
  const lit = (page: Page) => page.locator('[data-testid="waiting-player"][data-lit="true"]');
  await gather(host, 'Asha');
  await expect(lit(host)).toHaveCount(2, { timeout: 5_000 });
  await expect(host.getByTestId('waiting-player').filter({ hasText: 'Mira' })).toHaveAttribute('data-lit', 'false');
  await expect(players.Mira.getByText(MEMORIES.Ravi)).toHaveCount(0);
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/play-390-gather-waiting.png`, fullPage: true });
  await players.Mira.screenshot({ path: `${SHOTS}/play-390-gather-write.png`, fullPage: true });
  await gather(players.Mira, 'Mira', true);

  // ——— Decoy vote: three real entries + one fake, anonymous ———
  for (const page of everyone) {
    await expect(page.getByTestId('decoy')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('entry')).toHaveCount(4);
    await expect(page.getByText('One of these never happened.')).toBeVisible();
  }
  const texts = (await host.getByTestId('entry').allTextContents()).map((t) => t.replace(/YOURS$/, '').trim());
  for (const memory of Object.values(MEMORIES)) expect(texts).toContain(memory);
  const fake = texts.find((t) => !Object.values(MEMORIES).includes(t))!;
  expect(fake).toBeTruthy();
  await expect(host.getByTestId('decoy').getByTestId('offline-host')).toBeVisible(); // honest label

  for (const [name, page] of Object.entries(players)) {
    const own = page.locator('[data-testid="entry"][data-yours="true"]');
    await expect(own).toHaveCount(1);
    await expect(own).toContainText(MEMORIES[name]);
    await expect(own).toBeDisabled();
  }
  await host.waitForTimeout(2500);
  await host.getByTestId('entry').filter({ hasText: fake }).click();
  await host.screenshot({ path: `${SHOTS}/play-390-decoy-choose.png`, fullPage: true });

  // Asha and Ravi find the fake; Mira is fooled by Ravi's (true) banana story.
  await host.getByRole('button', { name: 'This one never happened' }).click();
  await vote(players.Ravi, fake);
  await vote(players.Mira, MEMORIES.Ravi, true);

  // ——— Reveal ———
  for (const page of everyone) {
    await expect(page.getByTestId('reveal-stage')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('fake-entry')).toContainText(fake);
    await expect(page.getByTestId('spotted')).toHaveText('Asha and Ravi saw through it.');
    const awards = page.getByTestId('award');
    await expect(awards.filter({ hasText: 'SHARP EYE' })).toContainText('Asha and Ravi');
    await expect(awards.filter({ hasText: 'TOO GOOD TO BE TRUE' })).toContainText('Ravi');
    const chronicle = page.getByTestId('chronicle');
    for (const [name, memory] of Object.entries(MEMORIES)) {
      await expect(chronicle).toContainText(name);
      await expect(chronicle).toContainText(memory);
    }
    await expect(chronicle).not.toContainText(fake);
    await expect(chronicle.getByTestId('offline-host')).toBeVisible();
  }
  const whose = host.getByTestId('reveal-entry');
  await expect(whose.filter({ hasText: MEMORIES.Mira })).toContainText('Mira');
  await expect(whose.filter({ hasText: fake })).toContainText('(invented)');

  await host.waitForTimeout(4500);
  await host.screenshot({ path: `${SHOTS}/play-390-reveal-unmask.png` });
  // The beats run on timers: wait until the last one has truly faded in (opacity, not just in the DOM).
  const settled = (page: Page) =>
    expect.poll(() => page.getByTestId('reveal-end').evaluate((el) => getComputedStyle(el).opacity), { timeout: 40_000 }).toBe('1');
  await Promise.all([settled(host), settled(players.Ravi)]);
  await expect(players.Ravi.getByTestId('waiting-host')).toHaveText('Waiting for Asha…');
  const cont = host.getByRole('button', { name: 'Continue' });
  await expect(cont).toBeEnabled();
  await host.screenshot({ path: `${SHOTS}/play-390-reveal-full.png`, fullPage: true });

  // ——— Twist: the year turns, the sky gusts, each role gets its own question ———
  await cont.click();
  for (const page of everyone) {
    await expect(page.getByTestId('twist')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('STAGE 3 OF 4')).toBeVisible();
    await expect.poll(async () => Number(await page.getByTestId('sky').getAttribute('data-gusts')), { timeout: 8_000 }).toBeGreaterThan(0);
  }
  await expect(host.getByTestId('twist').getByTestId('offline-host')).toBeVisible();
  await expect(host.getByTestId('twist-event')).toContainText('Asha');
  // each player's own question comes through their role (fallback: "As The Archivist: …")
  for (const page of everyone) await expect(page.getByTestId('twist-prompt')).toContainText(/^As The /);
  await players.Mira.waitForTimeout(3000);
  await players.Mira.screenshot({ path: `${SHOTS}/play-390-twist.png`, fullPage: true });
  await wide(host, `${SHOTS}/play-1440-twist.png`);

  await answer(players.Ravi, TWIST.Ravi);
  await answer(host, TWIST.Asha);
  await expect(players.Mira.getByText(TWIST.Ravi)).toHaveCount(0); // never before the reveal
  await answer(players.Mira, TWIST.Mira, true);

  // ——— Twist reveal: every answer, by name ———
  for (const page of everyone) {
    await expect(page.getByTestId('twist-reveal')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('twist-answer')).toHaveCount(3);
    for (const [name, text] of Object.entries(TWIST)) {
      await expect(page.getByTestId('twist-answer').filter({ hasText: text })).toContainText(name);
    }
  }
  await expect.poll(() => host.getByTestId('twist-reveal-end').evaluate((el) => getComputedStyle(el).opacity), { timeout: 30_000 }).toBe('1');
  await host.screenshot({ path: `${SHOTS}/play-390-twist-reveal.png`, fullPage: true });
  await wide(host, `${SHOTS}/play-1440-twist-reveal.png`);
  await host.getByRole('button', { name: 'Continue' }).click();

  // ——— Gift: everyone writes for someone else, and the targets are a derangement ———
  const ids: Record<string, string> = {};
  const targets: Record<string, string> = {};
  for (const [name, page] of Object.entries(players)) {
    await expect(page.getByTestId('gift')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('STAGE 4 OF 4')).toBeVisible();
    ids[name] = (await page.getByTestId('lantern').filter({ hasText: 'Your lantern' }).getAttribute('data-player'))!;
    targets[name] = (await page.getByTestId('gift-target').getAttribute('data-target-id'))!;
    await expect(page.getByText(/Write a 2027 prophecy for /)).toBeVisible();
  }
  const nameOf = Object.fromEntries(Object.entries(ids).map(([n, id]) => [id, n]));
  for (const name of Object.keys(players)) expect(targets[name]).not.toBe(ids[name]);
  expect(new Set(Object.values(targets))).toEqual(new Set(Object.values(ids)));
  await players.Ravi.waitForTimeout(3000);
  await players.Ravi.screenshot({ path: `${SHOTS}/play-390-gift.png`, fullPage: true });
  await wide(players.Ravi, `${SHOTS}/play-1440-gift.png`);

  await answer(players.Ravi, GIFTS.Ravi, false, 'Send it');
  await answer(host, GIFTS.Asha, false, 'Send it');
  await answer(players.Mira, GIFTS.Mira, true, 'Send it');

  // ——— Finale: the constellation, every gift verbatim, a keepsake to keep ———
  for (const page of everyone) {
    await expect(page.getByTestId('finale')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('sky')).toHaveAttribute('data-constellation', 'true');
    const gifts = page.getByTestId('keepsake-gift');
    await expect(gifts).toHaveCount(3);
    for (const [name, text] of Object.entries(GIFTS)) {
      const gift = gifts.filter({ has: page.getByTestId('keepsake-gift-text').getByText(`“${text}”`, { exact: true }) });
      await expect(gift).toHaveCount(1);
      await expect(gift).toHaveAttribute('data-from', ids[name]);
      await expect(gift).toHaveAttribute('data-to', targets[name]);
      await expect(gift).toContainText(`${name.toUpperCase()} → ${nameOf[targets[name]].toUpperCase()}`);
    }
    await expect(page.getByTestId('keepsake-names')).toHaveText('Asha · Ravi · Mira');
  }
  await expect(host.getByTestId('sky')).toHaveAttribute('data-threads', '3', { timeout: 15_000 });
  await host.screenshot({ path: `${SHOTS}/play-390-finale-sky.png` });
  await wide(host, `${SHOTS}/play-1440-finale-sky.png`);
  const keepsake = host.getByTestId('keepsake');
  await expect.poll(() => keepsake.evaluate((el) => getComputedStyle(el.parentElement!).opacity), { timeout: 20_000 }).toBe('1');
  await host.screenshot({ path: `${SHOTS}/play-390-finale.png`, fullPage: true });
  await wide(host, `${SHOTS}/play-1440-finale.png`, true);

  const [download] = await Promise.all([
    host.waitForEvent('download', { timeout: 45_000 }),
    host.getByRole('button', { name: 'Save keepsake' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('afterglow-the-2027-time-capsule.png');
  const png = readFileSync((await download.path())!);
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(png.length).toBeGreaterThan(20_000);
  writeFileSync(`${SHOTS}/keepsake-export.png`, png);
  await expect(host.getByRole('link', { name: 'Start a new experience' })).toHaveAttribute('href', '/');
  await expect(host.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute('href', /wa\.me.*2027%20Time%20Capsule/);

  await Promise.all([hostCtx.close(), ravi.ctx.close(), mira.ctx.close()]);
});
