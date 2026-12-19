import { test, expect, type Page } from '@playwright/test';

// The test backend runs with AI_FORCE_FALLBACK=1, so content is the hand-written fallback.
const SHOTS = 'tests/screenshots';
const SENTENCE = "New Year's Eve with my family, 4 of us in 3 cities";
const INPUT = 'Describe the moment you want to experience';

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`create flow reaches the reveal at ${size.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const w = size.width;
    await page.setViewportSize(size);
    await page.goto('/');
    await page.getByLabel(INPUT).fill(SENTENCE);
    await page.getByRole('button', { name: 'Create the experience' }).click();

    // 1. Reading → understood chips
    await expect(page.getByTestId('reading')).toBeVisible();
    const chips = page.getByTestId('understood');
    await expect(chips).toBeVisible({ timeout: 15_000 });
    for (const text of ["New Year's Eve", 'family', '4 people', '3 cities']) {
      await expect(chips).toContainText(text);
    }
    await expect(page.getByTestId('offline-host')).toBeVisible();

    // 2. One follow-up, answered with one tap
    const followUp = page.getByTestId('follow-up');
    if (await followUp.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SHOTS}/create-${w}-understood.png` });
      await followUp.getByRole('button', { name: '40 min' }).click();
      await expect(followUp).toBeHidden();
    }
    await expect(chips).toContainText('40 min');

    // 3. Writing scene (no spinner)
    await page.getByRole('button', { name: 'Write our experience' }).click();
    await expect(page.getByTestId('writing')).toBeVisible();
    await expect(page.getByText('THE HOST IS WRITING')).toBeVisible();
    await page.waitForTimeout(2600);
    await page.screenshot({ path: `${SHOTS}/create-${w}-writing.png` });

    // 4. Reveal
    const reveal = page.getByTestId('reveal');
    await expect(reveal).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Lantern Sorting');
    await expect(reveal.getByTestId('offline-host')).toBeVisible();
    await expect(page.getByTestId('host')).toContainText('Old Lamplighter Ines');
    await expect(page.getByTestId('lantern-type')).toHaveCount(4);
    await expect(page.getByTestId('stage')).toHaveCount(5);
    await expect(page.getByTestId('checks')).toContainText('4 questions, 4 lanterns');
    await expect(page.getByTestId('checks')).toContainText('Taps only, no typing');
    await expect(page.getByTestId('checks')).toContainText('Works across cities');
    await page.waitForTimeout(3500); // opening titles finish
    await noOverflow(page);
    await page.screenshot({ path: `${SHOTS}/create-${w}-reveal.png` });

    await page.getByTestId('stage').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/create-${w}-journey.png` });

    // 5. Open the room → host lobby
    const open = page.getByRole('button', { name: 'Open the room' });
    await expect(open).toBeDisabled();
    await page.getByPlaceholder('What should everyone call you?').fill('Asha');
    await open.click();
    await expect(page).toHaveURL(/\/r\/[A-HJKMNP-Z2-9]{6}$/);
    await expect(page.getByTestId('host-lobby')).toBeVisible({ timeout: 10_000 });
  });
}

test('no follow-up when the sentence gives a duration', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(INPUT).fill('Christmas with 6 college friends, 45 minutes');
  await page.getByRole('button', { name: 'Create the experience' }).click();
  await expect(page.getByTestId('understood')).toContainText('45 min', { timeout: 15_000 });
  await expect(page.getByTestId('follow-up')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Write our experience' })).toBeVisible();
});
