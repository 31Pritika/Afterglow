import { readFileSync, writeFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { createAndOpen, joinAs, PHONE, SHOTS } from './helpers';

// The Lantern Sorting, start to keepsake, with three browser contexts (host + two guests). The
// backend is offline (AI_FORCE_FALLBACK=1): the hand-written New Year's Eve set, templated personal
// questions, readings and identity. Types are recomputed here from the set's weights and compared.

// The fallback set's weights, per question → option → [Hearthkeeper, Wayfinder, Firefly, Stargazer].
const WEIGHTS = [
  [[3, 0, 0, 1], [0, 3, 1, 0], [0, 0, 3, 0], [1, 0, 0, 3]],
  [[3, 0, 0, 1], [0, 2, 3, 0]],
  [[1, 0, 3, 0], [1, 2, 0, 1], [0, 1, 0, 3]],
  [[3, 0, 1, 0], [1, 3, 0, 0], [0, 0, 3, 1], [0, 1, 0, 3]],
];
const TYPES = ['The Hearthkeeper', 'The Wayfinder', 'The Firefly', 'The Stargazer'];
const PROMISES = ['A call every Sunday', 'A voice note when I think of you', 'One photo a week, no caption needed', 'A visit before the summer'];

// Mira's answers tie Hearthkeeper and Firefly (7–7); her personal question breaks the tie.
const ANSWERS: Record<string, number[]> = { Asha: [0, 0, 0, 0], Ravi: [1, 1, 1, 1], Mira: [2, 0, 0, 0] };
const PERSONAL: Record<string, number> = { Asha: 0, Ravi: 0, Mira: 1 };

/** The deterministic scoring, as the backend does it (fallback personal question: A=3, B=3, both=1/1). */
function expectedType(answers: number[], personal: number) {
  const totals = [0, 0, 0, 0];
  answers.forEach((o, q) => WEIGHTS[q][o].forEach((w, i) => (totals[i] += w)));
  const [a, b] = [0, 1, 2, 3].sort((x, y) => totals[y] - totals[x] || x - y);
  const tie = [0, 0, 0, 0];
  const [wa, wb] = [[3, 0], [0, 3], [1, 1]][personal];
  tie[a] = wa;
  tie[b] = wb;
  const final = totals.map((t, i) => t + tie[i]);
  const best = Math.max(...final);
  const tied = [0, 1, 2, 3].filter((i) => final[i] === best);
  const topTie = Math.max(...tied.map((i) => tie[i]));
  return tied.find((i) => tie[i] === topTie)!;
}

/** The room as this player's browser sees it from the API: used to prove nothing leaks. */
async function apiView(page: Page, code: string) {
  const creds = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), `afterglow:room:${code}`);
  const res = await page.request.get(`/api/rooms/${code}?player_id=${creds.player_id}&token=${creds.token}`);
  return res.json();
}

const sky = (page: Page) => page.getByTestId('sky');
const myId = (page: Page) => page.getByTestId('lantern').filter({ hasText: 'Your lantern' }).getAttribute('data-player');

test('three players sort their lanterns, talk, promise, and keep the keepsake', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const expected = Object.fromEntries(Object.keys(ANSWERS).map((n) => [n, expectedType(ANSWERS[n], PERSONAL[n])]));
  expect(expected).toEqual({ Asha: 0, Ravi: 1, Mira: 2 }); // Mira: the tie went to the Firefly

  const hostCtx = await browser.newContext({ viewport: PHONE, baseURL });
  const host = await hostCtx.newPage();
  await createAndOpen(host, 'Asha');
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  const ravi = await joinAs(browser, baseURL, code, 'Ravi');
  const mira = await joinAs(browser, baseURL, code, 'Mira');
  const players: Record<string, Page> = { Asha: host, Ravi: ravi.page, Mira: mira.page };
  const everyone = Object.values(players);
  await expect(mira.page.getByText('Your lantern is unlit.')).toBeVisible();
  await expect(host.getByTestId('player')).toHaveCount(3, { timeout: 5_000 });
  const ids: Record<string, string> = {};
  for (const [n, page] of Object.entries(players)) ids[n] = (await myId(page))!;
  await host.getByRole('button', { name: 'Begin' }).click();

  // ——— Questions: one per screen, taps only, the lantern climbs ———
  for (const page of everyone) {
    await expect(page.getByTestId('questions')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('QUESTION 1 OF 4')).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0); // no typing in this format
  }
  const tap = async (page: Page, q: number, o: number) => {
    await expect(page.getByText(`QUESTION ${q + 1} OF 4`)).toBeVisible();
    await page.getByTestId('choice').nth(o).click();
  };
  await mira.page.waitForTimeout(1800);
  await mira.page.screenshot({ path: `${SHOTS}/sorting-390-questions.png` });

  for (let q = 0; q < 4; q++) await tap(players.Ravi, q, ANSWERS.Ravi[q]);
  await expect(players.Ravi.getByTestId('questions-done')).toBeVisible();
  for (const page of everyone) {
    await expect(page.locator(`[data-testid="lantern"][data-player="${ids.Ravi}"]`)).toHaveAttribute('data-risen', 'true', { timeout: 5_000 });
  }
  // Others see that Ravi answered, never what.
  let mv = await apiView(mira.page, code);
  expect(mv.sorting.progress).toEqual({ [ids.Ravi]: 4 });
  expect(mv.sorting.your_answers).toEqual([]);
  expect(JSON.stringify(mv)).not.toContain('weights');

  await tap(host, 0, 0);
  await tap(host, 1, 0); // halfway: Asha's lantern is between horizon and sky
  await expect(host.locator(`[data-testid="lantern"][data-player="${ids.Asha}"]`)).toHaveAttribute('data-risen', 'false');
  for (let q = 2; q < 4; q++) await tap(host, q, ANSWERS.Asha[q]);
  for (let q = 0; q < 4; q++) await tap(players.Mira, q, ANSWERS.Mira[q]);

  // ——— Personal question: one each, from their own answers ———
  for (const page of everyone) {
    await expect(page.getByTestId('personal')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('personal-question')).toContainText('You chose “');
    await expect(page.getByTestId('personal').getByTestId('choice')).toHaveCount(3);
  }
  await expect(players.Mira.getByTestId('personal').getByTestId('choice').nth(0)).toHaveText('The Hearthkeeper');
  await expect(players.Mira.getByTestId('personal').getByTestId('choice').nth(1)).toHaveText('The Firefly');
  await players.Mira.waitForTimeout(1500);
  await players.Mira.screenshot({ path: `${SHOTS}/sorting-390-personal.png` });
  for (const [n, page] of Object.entries(players)) await page.getByTestId('personal').getByTestId('choice').nth(PERSONAL[n]).click();

  // ——— Predict: Ravi guesses Asha right and Mira wrong; Mira guesses Asha wrong; Asha skips ———
  for (const page of everyone) await expect(page.getByTestId('predict')).toBeVisible({ timeout: 8_000 });
  const guess = async (page: Page, who: string, type: number) =>
    page.locator(`[data-testid="predict-player"][data-player="${ids[who]}"]`).getByTestId('predict-type').nth(type).click();
  await guess(players.Ravi, 'Asha', expected.Asha);
  await guess(players.Ravi, 'Mira', 3);
  await players.Ravi.waitForTimeout(800);
  await players.Ravi.screenshot({ path: `${SHOTS}/sorting-390-predict.png` });
  await players.Ravi.getByRole('button', { name: 'Lock in guesses' }).click();
  await guess(players.Mira, 'Asha', 1);
  await players.Mira.getByRole('button', { name: 'Lock in guesses' }).click();
  await expect(players.Mira.getByTestId('predict-done')).toBeVisible();
  mv = await apiView(mira.page, code); // still nothing about anyone's lantern
  expect(mv.sorting.revealed).toEqual([]);
  expect(mv.sorting.reveal).toBeNull();
  await host.getByRole('button', { name: 'Skip' }).click();

  // ——— The sorting: one player at a time, on every screen ———
  const order = ['Asha', 'Ravi', 'Mira'];
  for (const [i, name] of order.entries()) {
    for (const page of everyone) {
      const reveal = page.getByTestId('sorting-reveal');
      await expect(reveal).toBeVisible({ timeout: 15_000 });
      await expect(reveal).toHaveAttribute('data-player', ids[name]);
      await expect(page.getByTestId('reveal-name')).toContainText(name);
      await expect(page.getByTestId('reveal-type')).toHaveAttribute('data-type-index', String(expected[name]));
      await expect(page.getByTestId('reveal-type')).toHaveText(TYPES[expected[name]]);
    }
    // nobody later in the order is visible yet
    mv = await apiView(mira.page, code);
    expect(mv.sorting.revealed.map((r: { name: string }) => r.name)).toEqual(order.slice(0, i + 1));
    for (const later of order.slice(i + 1)) expect(JSON.stringify(mv)).not.toContain(`${later}, you chose`);

    // the lantern bursts into its colour on every screen
    for (const page of everyone) await expect(sky(page)).toHaveAttribute('data-bursts', String(i + 1), { timeout: 8_000 });
    for (const page of everyone) await expect(page.getByTestId('reveal-reading')).toBeVisible({ timeout: 8_000 });

    if (name === 'Asha') {
      // predictions, scored: Ravi saw it coming, and his spark flies to Asha's lantern
      await expect(host.getByTestId('reveal-guesses')).toHaveText('Ravi saw it coming.', { timeout: 10_000 });
      await expect(players.Ravi.getByTestId('reveal-guesses')).toHaveText('You saw it coming.');
      await expect.poll(async () => Number(await sky(host).getAttribute('data-sparks')), { timeout: 8_000 }).toBeGreaterThan(0);
      await host.waitForTimeout(1600);
      await host.screenshot({ path: `${SHOTS}/sorting-390-reveal.png` });
    }
    if (name === 'Ravi') await expect(host.getByTestId('reveal-guesses')).toHaveCount(0); // nobody guessed
    if (name === 'Mira') await expect(host.getByTestId('reveal-guesses')).toHaveText('Nobody saw that coming.', { timeout: 10_000 });

    // say it out loud: the question takes the screen, then the room goes quiet
    if (i > 0) for (const page of everyone) await page.getByRole('button', { name: 'Say it out loud →' }).click({ timeout: 15_000 });
    for (const page of everyone) {
      await expect(page.getByTestId('talk-question')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('talk-question')).toContainText(new RegExp(`^${name}, `));
      await expect(page.getByTestId('talk-quiet')).toContainText('Take your time — talk about it.', { timeout: 8_000 });
    }
    await expect(players.Ravi.getByRole('button', { name: /Next lantern|On to the promises/ })).toHaveCount(0);
    if (name === 'Asha') {
      await host.waitForTimeout(1800);
      await host.screenshot({ path: `${SHOTS}/sorting-390-talk.png` });
    }
    await host.getByRole('button', { name: i < 2 ? 'Next lantern' : 'On to the promises' }).click();
  }

  // ——— Keep the glow: a promise, for someone ———
  const PROMISE_PLAN: [string, number, string][] = [['Asha', 0, 'Ravi'], ['Ravi', 1, 'Mira'], ['Mira', 3, 'Asha']];
  for (const page of everyone) await expect(page.getByTestId('glow')).toBeVisible({ timeout: 15_000 });
  for (const [giver, p, to] of PROMISE_PLAN) {
    const page = players[giver];
    await page.getByTestId('promise').nth(p).click();
    await page.getByTestId('promise-to').filter({ hasText: to }).click();
    if (giver === 'Ravi') {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${SHOTS}/sorting-390-glow.png`, fullPage: true });
    }
    await page.getByRole('button', { name: 'Promise it' }).click();
    if (giver !== 'Mira') await expect(page.getByTestId('glow-made')).toContainText(PROMISES[p]);
  }

  // ——— Finale: identity, lanterns in their colours, a thread per promise, the keepsake ———
  for (const page of everyone) {
    await expect(page.getByTestId('finale')).toBeVisible({ timeout: 15_000 });
    await expect(sky(page)).toHaveAttribute('data-constellation', 'true');
    for (const name of order) {
      await expect(page.locator(`[data-testid="keepsake-member"][data-player="${ids[name]}"]`)).toHaveAttribute('data-type-index', String(expected[name]));
      await expect(page.getByTestId('keepsake-member').filter({ hasText: name })).toContainText(TYPES[expected[name]]);
    }
    const promises = page.getByTestId('keepsake-promise');
    await expect(promises).toHaveCount(3);
    for (const [giver, p, to] of PROMISE_PLAN) {
      const line = `${giver} → ${to}: ${PROMISES[p][0].toLowerCase()}${PROMISES[p].slice(1)}`;
      await expect(promises.filter({ hasText: line })).toHaveCount(1);
    }
    await expect(page.getByTestId('keepsake-identity')).toHaveText('The Hearthkeeper Constellation');
    await expect(page.getByTestId('keepsake-lines').locator('p')).toHaveCount(2);
    await expect(page.getByTestId('best-guesser')).toHaveText('Knew you best: Ravi, 1 of 2.');
  }
  await expect(host.getByTestId('sky')).toHaveAttribute('data-threads', '3', { timeout: 15_000 });
  const keepsake = host.getByTestId('keepsake');
  await expect.poll(() => keepsake.evaluate((el) => getComputedStyle(el.parentElement!).opacity), { timeout: 20_000 }).toBe('1');
  await host.screenshot({ path: `${SHOTS}/sorting-390-finale-sky.png` });
  await host.screenshot({ path: `${SHOTS}/sorting-390-finale.png`, fullPage: true });

  const [download] = await Promise.all([
    host.waitForEvent('download', { timeout: 45_000 }),
    host.getByRole('button', { name: 'Save keepsake' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('afterglow-the-2027-lantern-map.png');
  const png = readFileSync((await download.path())!);
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(png.length).toBeGreaterThan(20_000);
  writeFileSync(`${SHOTS}/keepsake-export.png`, png);
  await expect(host.getByRole('link', { name: 'New experience' })).toHaveAttribute('href', '/');
  const share = host.getByRole('link', { name: 'Light a lantern for someone who couldn’t join' });
  await expect(share).toHaveAttribute('href', new RegExp(`wa\\.me.*%2Fk%2F${code}`));

  // The shared link opens the keepsake for someone who couldn't join.
  const away = await browser.newContext({ viewport: PHONE, baseURL });
  const friend = await away.newPage();
  await friend.goto(`/k/${code}`);
  await expect(friend.getByText('A LANTERN WAS LIT FOR YOU')).toBeVisible();
  await expect(friend.getByTestId('keepsake-promise')).toHaveCount(3);

  await Promise.all([hostCtx.close(), ravi.ctx.close(), mira.ctx.close(), away.close()]);
});
