import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

declare global { interface Window { moveSoundStarts: number } }
async function monitorSounds(page: Page) {
  await page.addInitScript(() => {
    window.moveSoundStarts = 0;
    const createOscillator = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const oscillator = createOscillator.call(this);
      const start = oscillator.start.bind(oscillator);
      oscillator.start = when => { window.moveSoundStarts++; start(when); };
      return oscillator;
    };
  });
}
const soundStarts = (page: Page) => page.evaluate(() => window.moveSoundStarts);

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Versus computer', exact: true })).toBeVisible();
  await expect(page.getByText('Loading game and chat history…')).toHaveCount(0);
}
async function mode(page: Page, tournament = false) {
  await page.getByRole('button', { name: tournament ? 'Network tournament' : 'Network 1-on-1', exact: true }).click();
}
async function create(page: Page, name: string, tournament = false) {
  await page.getByLabel('Room name').fill(name);
  await page.getByRole('button', { name: tournament ? 'Create tournament' : 'Create match', exact: true }).click();
}
async function join(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: 'Join room', exact: true }).click();
}
async function selectMatch(page: Page) {
  await page.getByRole('button').filter({ hasText: 'Your match' }).first().click();
  await expect(page.locator('.board')).toBeVisible();
}
async function move(page: Page, from: string, to: string) {
  await page.locator(`[data-square="${from}"]`).click();
  await expect(page.locator(`[data-square="${to}"]`)).toHaveClass(/legal/);
  await page.locator(`[data-square="${to}"]`).click();
}

test('computer play uses the worker, restores history, and remains usable on mobile', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  await expect(page).toHaveTitle('Chinese Chess');
  await expect(page.locator('.brand')).toContainText('Chinese Chess');
  await expect(page.locator('footer')).toContainText(`Chinese Chess v${version}`);
  await expect(page.locator('.cell.piece')).toHaveCount(32);
  await expect(page.locator('[data-square="e0"] svg text')).toHaveText('帥');
  await expect(page.locator('[data-square="e9"] svg text')).toHaveText('將');
  await move(page, 'a3', 'a4');
  await expect(page.locator('.moves li')).toHaveCount(2, { timeout: 10000 });
  await expect(page.locator('.move-path')).toHaveCount(2);
  await expect(page.locator('.move-path[data-side="red"]')).toHaveAttribute('data-move', 'a3a4');
  await expect(page.locator('.move-paths')).toHaveCSS('pointer-events', 'none');
  await page.reload();
  await expect(page.locator('.moves li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Take back', exact: true }).click();
  await page.getByRole('button', { name: /Match options/ }).click();
  await expect(page.getByText('The river is quiet. Make the first move.')).toBeVisible();
  await page.getByRole('button', { name: 'Close match options' }).click();
  await expect(page.locator('.move-path')).toHaveCount(0);
  await page.getByRole('button', { name: 'Game settings' }).click();
  await page.getByLabel('Difficulty').selectOption('advanced');
  await page.getByLabel('Your side').selectOption('black');
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await expect(page.locator('.moves li:not(.empty)')).toHaveCount(1, { timeout: 10000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('checkmate is obvious on the board and survives reload and rotation', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('xiangqi-solo')) {
      localStorage.setItem('xiangqi-solo', JSON.stringify({
        moves: [
          'g0e2', 'f9e8', 'b2b9', 'e8d7', 'b0a2', 'h7h0', 'i0h0', 'b7c7',
          'a2b0', 'c7c3', 'h2h7', 'a9a7', 'h7h3', 'c3d3', 'e2g4', 'e9f9',
          'a0a1', 'f9f8', 'h3h1', 'd3b3', 'h0i0', 'b3b5', 'i0i2', 'b5c5',
          'b9b5', 'c5e5', 'h1e1', 'a7b7', 'c0e2', 'b7b6', 'a1a2', 'e5d5',
          'b0d1', 'd5d6', 'e2c4', 'd6d3', 'e1e6', 'b6b7', 'b5a5', 'd9e8',
          'a5c5', 'd3g3', 'e6e4', 'g3f3', 'c5d5', 'f3a3', 'i2e2', 'c9e7',
          'd1b0', 'i9i8', 'd5g5', 'a3a5', 'g5d5', 'c6c5', 'e2h2', 'b7b0',
          'd5a5', 'b0b1', 'e4e5', 'b1f1', 'h2h4', 'h9i7', 'h4h6', 'i8i9',
          'e5h5', 'f1e1', 'd0e1', 'a6a5', 'a2a3', 'i9h9', 'h5h2', 'a5a4',
          'g4i2', 'e7c9', 'h2f2', 'e8d9', 'h6h2', 'c9e7', 'f2a2', 'a4a3',
          'h2c2', 'd7e8', 'c2f2', 'e8f7', 'f2d2', 'h9h3', 'd2d1', 'c5c4',
          'e1d0', 'h3i3', 'a2f2', 'i3f3', 'f2g2', 'f3f0', 'e0f0', 'e7c5',
          'g2e2', 'i7g8', 'd1f1', 'i6i5',
        ], result: null, human: 'red', level: 'beginner',
      }));
    }
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  await expect(page.locator('.mate-banner')).toHaveCount(0);
  await move(page, 'f1', 'f7');
  const banner = page.locator('.board .mate-banner');
  await expect(banner).toContainText('Checkmate');
  await expect(banner).toContainText('Red wins');
  await expect(banner).toBeInViewport({ ratio: 1 });
  await expect(banner).toHaveCSS('pointer-events', 'none');
  await expect(page.locator('.checkmated')).toHaveCount(1);
  await expect(page.locator('[data-square="f8"]')).toHaveClass(/checkmated/);
  await expect(page.locator('[data-square="f8"] svg text')).toHaveText('將');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(banner).toContainText('Checkmate');
  await page.getByRole('button', { name: /Match options/ }).click();
  await page.getByRole('button', { name: 'Flip board', exact: true }).click();
  await expect(page.locator('[data-square="f8"]')).toHaveClass(/checkmated/);
  await expect(banner).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Take back', exact: true }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.locator('.checkmated')).toHaveCount(0);
});

test('captured pieces follow each player, rotation, restoration and takeback', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('xiangqi-solo')) {
      localStorage.setItem('xiangqi-solo', JSON.stringify({
        moves: ['b2b9', 'h7h0'], result: null, human: 'red', level: 'beginner',
      }));
    }
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  const red = page.getByRole('group', { name: 'Pieces captured by Red', exact: true });
  const black = page.getByRole('group', { name: 'Pieces captured by Black', exact: true });
  await expect(red.getByRole('img', { name: 'black Horse' })).toBeVisible();
  await expect(black.getByRole('img', { name: 'red Horse' })).toBeVisible();
  await expect(red).toBeInViewport({ ratio: 1 });
  await expect(black).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Move hint', exact: true })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  await expect(page.locator('.captured-pieces').first()).toHaveAttribute('aria-label', 'Pieces captured by Black');
  await page.getByRole('button', { name: /Match options/ }).click();
  await page.getByRole('button', { name: 'Flip board', exact: true }).click();
  await expect(page.locator('.captured-pieces').first()).toHaveAttribute('aria-label', 'Pieces captured by Red');
  await page.reload();
  await expect(red.getByRole('img')).toHaveCount(1);
  await expect(black.getByRole('img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Take back', exact: true }).click();
  await expect(page.locator('.captured-pieces')).toHaveCount(0);
});

test('two browser tabs can play a duel and restore it', async ({ context, page }) => {
  const peer = await context.newPage();
  await monitorSounds(page); await monitorSounds(peer);
  await open(page); await open(peer);
  await mode(page); await mode(peer);
  await create(page, 'Friendly river');
  await join(peer, 'Friendly river');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await selectMatch(page); await selectMatch(peer);
  await page.getByRole('button', { name: 'Rooms & matches' }).click();
  await expect(page.getByRole('dialog', { name: 'Rooms & matches' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Rooms & matches' }).getByRole('button').filter({ hasText: 'Your match' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Rooms & matches' })).toBeHidden();
  await move(page, 'a3', 'a4');
  await expect.poll(() => soundStarts(page)).toBe(1);
  await expect.poll(() => soundStarts(peer)).toBe(1);
  await expect(peer.getByRole('heading', { name: 'Black to move', exact: true })).toBeVisible();
  await move(peer, 'a6', 'a5');
  await expect.poll(() => soundStarts(page)).toBe(2);
  await expect.poll(() => soundStarts(peer)).toBe(2);
  await expect(page.locator('.moves li')).toHaveCount(2);
  await expect(page.locator('.move-path[data-side="red"]')).toHaveAttribute('data-move', 'a3a4');
  await expect(page.locator('.move-path[data-side="black"]')).toHaveAttribute('data-move', 'a6a5');
  await peer.reload(); await mode(peer);
  await peer.getByRole('button', { name: /Friendly river/ }).click();
  await selectMatch(peer);
  await expect(peer.locator('.moves li')).toHaveCount(2);
  expect(await soundStarts(peer)).toBe(0);
  await expect(peer.locator('.move-path')).toHaveCount(2);
  peer.on('dialog', dialog => dialog.accept());
  await peer.getByRole('button', { name: /Match options/ }).click();
  await peer.getByRole('button', { name: 'Resign', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Red wins', exact: true })).toBeVisible();
});

test('move sounds distinguish captures, stay silent for hints, and remember mute', async ({ page }) => {
  await monitorSounds(page);
  await open(page);
  expect(await soundStarts(page)).toBe(0);
  await move(page, 'a3', 'a4');
  await expect(page.locator('.moves li')).toHaveCount(2);
  await expect.poll(() => soundStarts(page)).toBe(2);
  await page.getByRole('button', { name: 'Move hint', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Suggested move:' })).toBeVisible();
  expect(await soundStarts(page)).toBe(2);
  await expect(page.locator('header').getByRole('button', { name: /move sounds/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Game settings', exact: true }).click();
  await page.getByRole('dialog', { name: 'Game settings' }).getByRole('button', { name: 'Mute move sounds', exact: true }).click();
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await move(page, 'c3', 'c4');
  await expect(page.locator('.moves li')).toHaveCount(4);
  expect(await soundStarts(page)).toBe(2);
  await page.reload();
  await page.getByRole('button', { name: 'Game settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enable move sounds', exact: true })).toBeVisible();
  expect(await soundStarts(page)).toBe(0);
  await page.getByRole('button', { name: 'Enable move sounds', exact: true }).click();
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await page.getByRole('button', { name: /Match options/ }).click();
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  expect(await soundStarts(page)).toBe(0);
  await move(page, 'b2', 'b9');
  await expect(page.locator('.moves li')).toHaveCount(2);
  await expect.poll(() => soundStarts(page)).toBeGreaterThanOrEqual(3);
  await expect(page.getByText('Sound unavailable:', { exact: false })).toHaveCount(0);
  await mode(page);
  await page.getByRole('button', { name: 'Game settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Game settings' });
  await expect(settings.getByRole('button', { name: 'Mute move sounds', exact: true })).toBeVisible();
  await expect(settings.getByLabel('Difficulty')).toHaveCount(0);
  await settings.getByRole('button', { name: 'Mute move sounds', exact: true }).click();
  await page.getByRole('button', { name: 'Close game settings' }).click();
});

test('computer hints highlight a legal move without playing it and reset with the game', async ({ page }) => {
  await open(page);
  const originalPieces = await page.locator('.cell.piece').evaluateAll(elements => elements.map(element => ({
    square: element.getAttribute('data-square'), glyph: element.textContent,
    background: getComputedStyle(element).backgroundImage, color: getComputedStyle(element).color,
  })));
  await page.getByRole('button', { name: 'Move hint', exact: true }).click();
  const suggestion = page.getByRole('status').filter({ hasText: 'Suggested move:' });
  await expect(suggestion).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.cell.hint')).toHaveCount(2);
  await expect(page.locator('.moves li:not(.empty)')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Red to move', exact: true })).toBeVisible();
  const piece = page.locator('.cell.hint.piece').first();
  const appearance = await piece.evaluate(element => {
    const style = getComputedStyle(element);
    return { glyph: element.textContent, background: style.backgroundImage, color: style.color };
  });
  const hintedSquare = await piece.getAttribute('data-square');
  const original = originalPieces.find(p => p.square === hintedSquare)!;
  expect(appearance).toEqual({ glyph: original.glyph, background: original.background, color: original.color });
  await piece.hover();
  await expect.poll(() => piece.evaluate(element => getComputedStyle(element).backgroundImage)).toBe(appearance.background);
  await expect(piece).toHaveText(appearance.glyph!);
  await expect(piece).toHaveCSS('color', appearance.color);
  await expect(piece).toHaveCSS('outline-style', 'solid');
  await expect(piece).toHaveCSS('outline-color', 'rgb(36, 107, 161)');
  await page.getByRole('button', { name: /Match options/ }).click();
  await page.getByRole('button', { name: 'Flip board', exact: true }).click();
  await expect(page.locator('.cell.hint')).toHaveCount(2);
  const text = await suggestion.textContent();
  const coordinates = text!.match(/([a-i][0-9]) → ([a-i][0-9])/)!;
  await page.locator(`[data-square="${coordinates[2]}"]`).click();
  await expect(suggestion).toHaveCount(0);
  await expect(page.locator('.cell.hint')).toHaveCount(0);
  await expect(page.locator('.moves li')).toHaveCount(2, { timeout: 10000 });
  await page.getByRole('button', { name: 'Move hint', exact: true }).click();
  await expect(suggestion).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: /Match options/ }).click();
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await expect(suggestion).toHaveCount(0);
  await expect(page.locator('.cell.hint')).toHaveCount(0);
  await mode(page);
  await expect(page.getByRole('button', { name: 'Move hint', exact: true })).toHaveCount(0);
});

test('three-player tournament schedules all pairs and updates standings', async ({ context, page }) => {
  const second = await context.newPage(), third = await context.newPage();
  for (const p of [page, second, third]) { await open(p); await mode(p, true); }
  await create(page, 'River Cup', true);
  await join(second, 'River Cup'); await join(third, 'River Cup');
  await expect(page.getByRole('button', { name: /River Cup 3 players/ })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.room-list button').filter({ hasText: ' vs ' })).toHaveCount(3);
  await selectMatch(second);
  second.on('dialog', dialog => dialog.accept());
  await second.getByRole('button', { name: /Match options/ }).click();
  await second.getByRole('button', { name: 'Resign', exact: true }).click();
  await expect(page.locator('tbody tr').first().locator('td').last()).toHaveText('1');
  await expect(third.locator('.room-list button').filter({ hasText: ' vs ' })).toHaveCount(3);
});

test('board and match actions fit common phone and desktop viewports', async ({ page }) => {
  for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1365, height: 768 }]) {
    await page.setViewportSize(viewport);
    await open(page);
    await expect(page.locator('.board')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Move hint', exact: true })).toBeInViewport({ ratio: 1 });
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    }));
    expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewportWidth);
    expect(dimensions.height).toBeLessThanOrEqual(dimensions.viewportHeight);
    await page.getByRole('button', { name: 'Game settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Game settings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Game settings' })).toBeHidden();
    await page.getByRole('button', { name: /Match options/ }).click();
    await expect(page.getByRole('dialog', { name: 'Match options' })).toBeVisible();
    await page.getByRole('button', { name: 'Close match options' }).click();
  }
});

test('Webxdc confirms sends and replays host history after reopening', async ({ page }) => {
  await page.addInitScript(() => {
    type Payload = { id: string; clock: number; player: { id: string; name: string }; type: string; room: string };
    let listener: ((update: { payload: unknown }) => void) | undefined;
    const history: Payload[] = JSON.parse(localStorage.getItem('host-history') ?? '[]');
    Object.assign(window, { webxdc: {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 0,
      setUpdateListener: async (callback: typeof listener) => {
        listener = callback;
        history.forEach(payload => callback?.({ payload }));
      },
      sendUpdate: ({ payload, summary }: { payload: Payload; summary: string }) => {
        history.push(payload);
        localStorage.setItem('host-history', JSON.stringify(history));
        localStorage.setItem('host-summary', summary);
        setTimeout(() => listener?.({ payload }), 20);
      },
    } });
  });
  await open(page); await mode(page);
  await create(page, 'Chat match');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('host-summary'))).toBe('Chinese Chess');
  await expect(page.getByText('Waiting for chat confirmation…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Chat match 1 players/ })).toBeVisible();
  await page.reload(); await mode(page);
  await expect(page.getByRole('button', { name: /Chat match 1 players/ })).toBeVisible();
  await expect(page.getByText('Browser demo:', { exact: false })).toHaveCount(0);
});
