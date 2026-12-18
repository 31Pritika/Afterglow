import { test, expect, type Page } from '@playwright/test';
import { createAndOpen, joinAs, PHONE, SHOTS } from './helpers';

// Three browser contexts = host + two guests. Backend is offline (AI_FORCE_FALLBACK=1), so the
// decoy comes from the fallback pool and the chronicle from the template: both use real entries.

const MEMORIES: Record<string, string> = {
  Asha: 'Taught Dad to video call and he spent the first ten minutes filming the ceiling fan.',
  Ravi: 'Ran the Mumbai half marathon in the rain, right behind a man dressed as a banana.',
  Mira: 'Burnt the Diwali laddoos so badly that the smoke alarm joined the celebration.',
};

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

test('three players gather, spot the decoy and see the reveal', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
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

  // ——— On to the twist (placeholder until Phase 6) ———
  await cont.click();
  for (const page of everyone) {
    await expect(page.getByTestId('twist-coming')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('STAGE 3 OF 4')).toBeVisible();
  }

  await Promise.all([hostCtx.close(), ravi.ctx.close(), mira.ctx.close()]);
});
