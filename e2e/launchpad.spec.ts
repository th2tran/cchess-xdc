import { test, expect } from '@playwright/test';

test('chooses computer options before starting a game', async ({ page }) => {
  await page.addInitScript(() => {
    const OriginalWorker = window.Worker;
    Object.assign(window, { workerCount: 0, Worker: class extends OriginalWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        (window as unknown as { workerCount: number }).workerCount++;
      }
    } });
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Choose how to play' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Versus computer', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => (window as unknown as { workerCount: number }).workerCount)).toBe(0);
  await expect(page.locator('.board')).toHaveCount(0);
  await page.getByRole('button', { name: 'Versus computer', exact: true }).click();
  await expect(page.getByLabel('Your side')).toHaveValue('black');
  await page.getByLabel('Difficulty').selectOption('advanced');
  await page.getByLabel('Your side').selectOption('red');
  await expect(page.getByLabel('Your side')).toHaveValue('red');
  await expect(page.getByText('6-ply search', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Start playing' }).click();
  await expect(page.locator('.board')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { workerCount: number }).workerCount)).toBe(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('xiangqi-solo')!))).toMatchObject({
    human: 'red', level: 'advanced', moves: [],
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('resumes saved games and enters either network lobby directly', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('xiangqi-solo')) {
      localStorage.setItem('xiangqi-solo', JSON.stringify({
        moves: ['a3a4', 'a6a5'], result: null, human: 'red', level: 'intermediate',
      }));
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Versus computer', exact: true }).click();
  await expect(page.getByLabel('Difficulty')).toHaveValue('intermediate');
  await expect(page.getByLabel('Your side')).toHaveValue('red');
  await expect(page.getByText('Your saved game will resume.')).toBeVisible();
  await page.getByLabel('Your side').selectOption('black');
  await expect(page.getByText('Changing sides starts a new game.')).toBeVisible();
  await page.getByLabel('Your side').selectOption('red');
  await page.getByRole('button', { name: 'Start playing' }).click();
  await expect(page.locator('.moves li')).toHaveCount(2);
  await page.reload();
  await page.getByRole('button', { name: 'Network 1-on-1', exact: true }).click();
  await expect(page.locator('app-network-lobby')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Network tournament', exact: true }).click();
  await expect(page.getByLabel('Room name')).toBeVisible();
});

test('opens the tutorial from the launchpad and returns without starting a game', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await expect(page.locator('app-tutorial')).toBeVisible();
  await page.getByRole('button', { name: 'Exit tutorial' }).click();
  await expect(page.getByRole('heading', { name: 'Choose how to play' })).toBeVisible();
  await expect(page.locator('app-game-screen')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('xiangqi-solo'))).toBeNull();
});
