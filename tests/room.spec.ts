import { test, expect } from '@playwright/test';
import { createAndOpen, PHONE, SHOTS } from './helpers';

// Two browser contexts = two players. Backend runs offline (AI_FORCE_FALLBACK=1).

test('host opens a room, guest joins by link, both begin the questions', async ({ browser, baseURL }) => {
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
  await expect(join.getByRole('heading', { level: 1 })).toHaveText('The Lantern Sorting');
  await guest.waitForTimeout(2500);
  await guest.screenshot({ path: `${SHOTS}/room-390-guest-join.png` });

  // A duplicate name is turned away politely
  await guest.getByPlaceholder('What should everyone call you?').fill('asha');
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(guest.getByRole('alert')).toContainText('already here');

  await guest.getByPlaceholder('What should everyone call you?').fill('Ravi');
  await guest.getByRole('button', { name: 'Join' }).click();

  // Guest: no roles in the sorting, straight to the waiting room with an unlit lantern
  await expect(guest.getByTestId('guest-lobby')).toBeVisible({ timeout: 8_000 });
  await expect(guest.getByTestId('role-reveal')).toHaveCount(0);
  await expect(guest.getByText('Your lantern is unlit.')).toBeVisible();
  await expect(guest.getByTestId('waiting')).toContainText('Waiting for Asha to begin');
  await guest.waitForTimeout(1500);
  await guest.screenshot({ path: `${SHOTS}/room-390-guest-lobby.png` });

  // Both see each other
  const guestPlayers = guest.getByTestId('player');
  await expect(guestPlayers).toHaveCount(2);
  await expect(guestPlayers.filter({ hasText: 'Asha' })).toContainText('HOST');
  const hostPlayers = host.getByTestId('player');
  await expect(hostPlayers).toHaveCount(2, { timeout: 5_000 });
  await expect(hostPlayers.filter({ hasText: 'Ravi' })).toBeVisible();
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/room-390-host-lobby.png`, fullPage: true });

  // A refresh keeps identity: no join screen, no second reveal
  await guest.reload();
  await expect(guest.getByTestId('guest-lobby')).toBeVisible();
  await expect(guest.getByTestId('join')).toHaveCount(0);

  // Host begins → both on the first question
  await host.getByRole('button', { name: 'Begin' }).click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId('questions')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('QUESTION 1 OF 4')).toBeVisible();
  }
  const hostQuestion = await host.getByTestId('question').textContent();
  await expect(guest.getByTestId('question')).toHaveText(hostQuestion!);

  await hostCtx.close();
  await guestCtx.close();
});

test('unknown room code shows a gentle message', async ({ page }) => {
  await page.goto('/r/ZZZZZZ');
  await expect(page.getByText('There’s no room called ZZZZZZ.')).toBeVisible();
});
