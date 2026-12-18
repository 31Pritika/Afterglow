import { test, expect, type Page } from '@playwright/test';

// Two browser contexts = two players. Backend runs offline (AI_FORCE_FALLBACK=1).
const SHOTS = 'tests/screenshots';
const PHONE = { width: 390, height: 844 };

async function createAndOpen(page: Page, host: string) {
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

test('host opens a room, guest joins by link, both begin stage 1', async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const hostCtx = await browser.newContext({ viewport: PHONE, baseURL });
  const guestCtx = await browser.newContext({ viewport: PHONE, baseURL });
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  // Host: create → open the room
  await createAndOpen(host, 'Asha');
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  await expect(host.getByRole('button', { name: 'Begin' })).toBeDisabled();
  await expect(host.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute(
    'href',
    new RegExp(`^https://wa\\.me/\\?text=.*${code}`),
  );

  // Guest: invite link → teaser + join
  await guest.goto(`/r/${code}`);
  const join = guest.getByTestId('join');
  await expect(join).toBeVisible();
  await expect(join.getByRole('heading', { level: 1 })).toHaveText('The Year We Had');
  await guest.waitForTimeout(2500);
  await guest.screenshot({ path: `${SHOTS}/room-390-guest-join.png` });

  // A duplicate name is turned away politely
  await guest.getByPlaceholder('What should everyone call you?').fill('asha');
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(guest.getByRole('alert')).toContainText('already here');

  await guest.getByPlaceholder('What should everyone call you?').fill('Ravi');
  await guest.getByRole('button', { name: 'Join' }).click();

  // Guest: role reveal, then the waiting room
  const reveal = guest.getByTestId('role-reveal');
  await expect(reveal).toBeVisible();
  await guest.waitForTimeout(3000);
  await guest.screenshot({ path: `${SHOTS}/room-390-guest-role.png` });
  const roleName = (await reveal.getByRole('heading', { level: 1 }).textContent())!.trim();
  await expect(guest.getByTestId('guest-lobby')).toBeVisible({ timeout: 8_000 });
  await expect(guest.getByTestId('waiting')).toContainText('Waiting for Asha to begin');

  // Both see each other, with roles
  const guestPlayers = guest.getByTestId('player');
  await expect(guestPlayers).toHaveCount(2);
  await expect(guestPlayers.filter({ hasText: 'Asha' })).toContainText('HOST');
  await expect(guestPlayers.filter({ hasText: 'Ravi' })).toContainText(roleName);
  const hostPlayers = host.getByTestId('player');
  await expect(hostPlayers).toHaveCount(2, { timeout: 5_000 });
  await expect(hostPlayers.filter({ hasText: 'Ravi' })).toContainText(roleName);
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/room-390-host-lobby.png`, fullPage: true });

  // A refresh keeps identity: no join screen, no second reveal
  await guest.reload();
  await expect(guest.getByTestId('guest-lobby')).toBeVisible();
  await expect(guest.getByTestId('join')).toHaveCount(0);

  // Host begins → both on stage 1
  await host.getByRole('button', { name: 'Begin' }).click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId('stage-opening')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('STAGE 1 OF 4')).toBeVisible();
  }
  const hostTitle = await host.getByTestId('stage-title').textContent();
  await expect(guest.getByTestId('stage-title')).toHaveText(hostTitle!);

  await hostCtx.close();
  await guestCtx.close();
});

test('unknown room code shows a gentle message', async ({ page }) => {
  await page.goto('/r/ZZZZZZ');
  await expect(page.getByText('There’s no room called ZZZZZZ.')).toBeVisible();
});
