import { chromium, test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

declare global { interface Window { moveSoundStarts: number; musicStarts: number; musicStops: number; musicSources: AudioBufferSourceNode[]; musicStoppedSources: AudioBufferSourceNode[] } }
async function monitorSounds(page: Page) {
  await page.addInitScript(() => {
    window.moveSoundStarts = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      if (this.buffer && this.buffer.duration < 2) window.moveSoundStarts++;
      return start.call(this, when, offset, duration);
    };
  });
}
const soundStarts = (page: Page) => page.evaluate(() => window.moveSoundStarts);

async function monitorMusic(page: Page) {
  await page.addInitScript(() => {
    window.musicStarts = 0;
    window.musicStops = 0;
    window.musicSources = [];
    window.musicStoppedSources = [];
    const start = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      if (this.buffer && this.buffer.duration >= 2) { window.musicStarts++; window.musicSources.push(this); }
      return start.call(this, when, offset, duration);
    };
    AudioBufferSourceNode.prototype.stop = function (when) {
      if (this.buffer && this.buffer.duration >= 2) { window.musicStops++; window.musicStoppedSources.push(this); }
      return stop.call(this, when);
    };
  });
}

test('diagnostic levels persist independently while log entries do not', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Game settings' }).click();
  await page.getByText('Diagnostic log', { exact: true }).click();
  const log = page.getByLabel('Diagnostic entries');
  await expect(log).toHaveValue(/App started: version=/);
  await expect(log).not.toHaveValue(/Music audio context created:/);
  await page.getByLabel('info', { exact: true }).uncheck();
  await expect(log).not.toHaveValue(/App started: version=/);
  await page.getByRole('button', { name: 'Clear log' }).click();
  await expect(log).toHaveValue('');
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Game settings' }).click();
  await page.getByText('Diagnostic log', { exact: true }).click();
  await expect(page.getByLabel('info', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('verbose', { exact: true })).toBeChecked();
  await expect(log).not.toHaveValue(/App started: version=/);
});

test('starts music during a match and respects a saved mute preference', async ({ baseURL }) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const page = await browser.newPage({ baseURL });
    await monitorMusic(page);
    await open(page);
    expect(await page.evaluate(() => window.musicStarts)).toBe(0);
    await startComputer(page);
    await expect.poll(() => page.evaluate(() => window.musicStarts)).toBe(1);
    await page.getByRole('button', { name: 'Game settings' }).click();
    await page.getByRole('button', { name: 'Mute background music' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Versus computer', exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.musicStarts)).toBe(0);
  } finally {
    await browser.close();
  }
});

test('background music stops outside an active match and has an independent saved mute control', async ({ page }) => {
  await monitorMusic(page);
  await open(page);
  expect(await page.evaluate(() => window.musicStarts)).toBe(0);
  await page.getByRole('button', { name: 'Game settings' }).click();
  expect(await page.evaluate(() => window.musicStarts)).toBe(0);
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await page.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await expect(page.locator('app-tutorial')).toBeVisible();
  expect(await page.evaluate(() => window.musicStarts)).toBe(0);
  await page.getByRole('button', { name: 'Exit tutorial' }).click();
  await startComputer(page);
  await expect.poll(() => page.evaluate(() => window.musicStarts)).toBe(1);
  await page.getByRole('button', { name: 'Game settings' }).click();
  await page.getByRole('button', { name: 'Mute move sounds' }).click();
  await expect(page.getByRole('button', { name: 'Enable move sounds' })).toBeVisible();
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await page.getByRole('button', { name: 'Network 1-on-1', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.musicStops)).toBe(1);
  expect(await page.evaluate(() => window.musicStarts)).toBe(1);
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  await expect(page.locator('app-tutorial')).toBeVisible();
  expect(await page.evaluate(() => window.musicStarts)).toBe(1);

  await page.getByRole('button', { name: 'Game settings' }).click();
  await page.getByRole('button', { name: 'Mute background music' }).click();
  expect(await page.evaluate(() => window.musicStops)).toBe(1);
  await page.getByRole('button', { name: 'Enable background music' }).click();
  expect(await page.evaluate(() => window.musicStarts)).toBe(1);
  await expect(page.getByRole('button', { name: 'Enable move sounds' })).toBeVisible();
  await page.getByRole('button', { name: 'Mute background music' }).click();
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Game settings' }).click();
  await expect(page.getByRole('button', { name: 'Enable background music' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enable move sounds' })).toBeVisible();
  expect(await page.evaluate(() => window.musicStarts)).toBe(0);
  await page.getByRole('button', { name: 'Enable background music' }).click();
  expect(await page.evaluate(() => window.musicStarts)).toBe(0);
});

test('sound and music volume sliders persist their values', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Game settings' }).click();
  const soundVolume = page.getByRole('slider', { name: 'Move sound volume' });
  const musicVolume = page.getByRole('slider', { name: 'Background music volume' });
  await soundVolume.evaluate(input => {
    const slider = input as HTMLInputElement;
    slider.value = '37';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await musicVolume.evaluate(input => {
    const slider = input as HTMLInputElement;
    slider.value = '64';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(soundVolume).toHaveValue('37');
  await expect(musicVolume).toHaveValue('64');
  await page.reload();
  await page.getByRole('button', { name: 'Game settings' }).click();
  await expect(page.getByRole('slider', { name: 'Move sound volume' })).toHaveValue('37');
  await expect(page.getByRole('slider', { name: 'Background music volume' })).toHaveValue('64');
});

test('playlist reports a failed transition and retries the next track', async ({ page }) => {
  await page.route('**/sounds/background_2.mp3', route => route.fulfill({ status: 404 }));
  await monitorMusic(page);
  await open(page);
  await startComputer(page);
  await page.getByRole('button', { name: 'Game settings' }).click();
  await expect.poll(() => page.evaluate(() => window.musicStarts)).toBe(1);
  await page.evaluate(() => { Math.random = () => 0; window.musicSources[0].stop(); });
  await expect(page.getByText('Music unavailable: Could not load background music: HTTP 404')).toBeVisible();
  await page.unroute('**/sounds/background_2.mp3');
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await expect.poll(() => page.evaluate(() => window.musicStarts)).toBe(2);
  await expect(page.getByText('Music unavailable: Could not load background music: HTTP 404')).toHaveCount(0);
});

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Versus computer', exact: true })).toBeVisible();
  await expect(page.getByText('Loading game and chat history…')).toHaveCount(0);
}
async function startComputer(page: Page) {
  await page.getByRole('button', { name: 'Versus computer', exact: true }).click();
  await page.getByRole('button', { name: 'Start playing' }).click();
}
async function useRedSide(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('xiangqi-solo')) {
      localStorage.setItem('xiangqi-solo', JSON.stringify({ moves: [], result: null, human: 'red', level: 'beginner' }));
    }
  });
}
async function mode(page: Page, tournament = false) {
  await page.getByRole('button', { name: tournament ? 'Network tournament' : 'Network 1-on-1', exact: true }).click();
}
async function create(page: Page, name: string) {
  await page.getByLabel('Room name').fill(name);
  await page.getByRole('button', { name: 'Create tournament', exact: true }).click();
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
async function openTutorial(page: Page) {
  await page.evaluate(() => { window.confirm = () => true; });
  await page.getByRole('button', { name: 'Tutorial', exact: true })
    .or(page.getByRole('button', { name: 'How to play', exact: true })).first().click();
  await expect(page.locator('app-tutorial')).toBeVisible();
}
async function mockTutorialNetwork(page: Page, spectator = false) {
  await page.addInitScript(({ spectator }) => {
    let listener: ((update: { payload: unknown }) => void) | undefined;
    let pending: unknown;
    let resolveSend: (() => void) | undefined;
    const alice = { id: 'alice', name: 'Alice' }, bob = { id: 'bob', name: 'Bob' };
    const history = [
      { id: 'create', clock: 1, player: alice, type: 'create', room: 'room', title: 'Chat match', kind: 'duel' },
      { id: 'join', clock: 2, player: bob, type: 'join', room: 'room' },
      { id: 'start', clock: 3, player: alice, type: 'start', room: 'room' },
    ];
    Object.assign(window, { webxdc: {
      selfAddr: spectator ? 'charlie' : 'alice', selfName: spectator ? 'Charlie' : 'Alice', sendUpdateInterval: 0,
      setUpdateListener: async (callback: typeof listener) => {
        listener = callback;
        history.forEach(payload => callback?.({ payload }));
      },
      sendUpdate: ({ payload }: { payload: unknown }) => {
        if (payload && typeof payload === 'object' && 'app' in payload && payload.app === 'cchess-xdc/1') {
          listener?.({ payload });
          return;
        }
        pending = payload;
        localStorage.setItem('tutorial-resignation', JSON.stringify(payload));
        return new Promise<void>(resolve => { resolveSend = resolve; });
      },
    } });
    window.addEventListener('tutorial-ack', () => { listener?.({ payload: pending }); resolveSend?.(); });
    window.addEventListener('tutorial-conflict', () => listener?.({ payload: {
      id: '!competing', clock: 4, player: alice, type: 'move', room: 'room',
      match: 'room:0:1', parent: 'start', move: 'a3a4',
    } }));
  }, { spectator });
  await open(page);
  await mode(page);
  await page.getByRole('button', { name: /Chat match 2 players/ }).click();
  if (spectator) {
    await page.getByRole('button').filter({ hasText: 'Watch' }).first().click();
  } else {
    await selectMatch(page);
  }
}

test('opening the tutorial asks before ending a computer game', async ({ page }) => {
  await useRedSide(page);
  await open(page);
  await startComputer(page);
  await move(page, 'a3', 'a4');
  await expect(page.locator('.moves li')).toHaveCount(2, { timeout: 10000 });
  const saved = await page.evaluate(() => localStorage.getItem('xiangqi-solo'));
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  await expect(page.locator('app-tutorial')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('xiangqi-solo'))).toBe(saved);
  await expect(page.locator('.moves li')).toHaveCount(2);

  await page.getByRole('button', { name: /Match options/ }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('dialog', { name: 'Match options' }).getByRole('button', { name: 'How to play', exact: true }).click();
  await expect(page.locator('app-tutorial .board')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('xiangqi-solo')!).result)).toBe('black');
  await page.getByRole('button', { name: 'Exit tutorial' }).click();
  await expect(page.locator('.game-panel h2[aria-live]')).toContainText('Black wins');
  await expect(page.locator('.moves li')).toHaveCount(2);
});

test('opening the tutorial resigns an active network match only after confirmation', async ({ page }) => {
  await mockTutorialNetwork(page);
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('tutorial-resignation'))).toBeNull();
  await expect(page.locator('app-tutorial')).toHaveCount(0);

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tutorial-resignation')!).type)).toBe('resign');
  await expect(page.getByText('Waiting for chat confirmation…')).toBeVisible();
  await expect(page.locator('app-tutorial')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('tutorial-ack')));
  await expect(page.locator('app-tutorial .board')).toBeVisible();
  await page.getByRole('button', { name: 'Exit tutorial' }).click();
  await expect(page.locator('.game-panel h2[aria-live]')).toContainText('Black wins');
});

test('a rejected network resignation does not open the tutorial', async ({ page }) => {
  await mockTutorialNetwork(page);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('tutorial-conflict')));
  await page.evaluate(() => window.dispatchEvent(new Event('tutorial-ack')));
  await expect(page.locator('app-tutorial')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('resignation was not accepted');
});

test('opening the tutorial as a spectator does not resign the match', async ({ page }) => {
  await mockTutorialNetwork(page, true);
  await expect(page.locator('.player-bar').last()).toContainText('BLACK');
  await page.evaluate(() => { window.confirm = () => { throw new Error('Unexpected confirmation'); }; });
  await page.getByRole('button', { name: 'How to play', exact: true }).click();
  await expect(page.locator('app-tutorial')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('tutorial-resignation'))).toBeNull();
  await page.getByRole('button', { name: 'Exit tutorial' }).click();
  await expect(page.getByText('Spectating this match.')).toBeVisible();
});

test('tutorial board aligns pieces and river with the game board at desktop and mobile sizes', async ({ page }) => {
  for (const viewport of [{ width: 1100, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await open(page);
    await openTutorial(page);
    const board = page.locator('app-tutorial .board');
    const geometry = await board.evaluate(element => {
      const svg = element.querySelector<SVGSVGElement>('.board-art')!;
      const matrix = svg.getScreenCTM()!;
      const center = (coord: string) => {
        const bounds = element.querySelector<HTMLElement>(`[data-square="${coord}"]`)!.getBoundingClientRect();
        return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      };
      const point = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(matrix);
      return {
        pieces: ['a9', 'e9', 'e5', 'e4', 'e0', 'i0'].map(coord => ({
          actual: center(coord),
          expected: point(40 + (8 - 'abcdefghi'.indexOf(coord[0])) * 50, 40 + Number(coord[1]) * 50),
        })),
        paths: Array.from(svg.querySelectorAll('path'), path => path.getAttribute('d')),
        labels: Array.from(svg.querySelectorAll('.river-label'), text => ({ text: text.textContent, y: text.getAttribute('y') })),
      };
    });
    for (const { actual, expected } of geometry.pieces) {
      expect(Math.abs(actual.x - expected.x)).toBeLessThan(2);
      expect(Math.abs(actual.y - expected.y)).toBeLessThan(2);
    }
    expect(geometry.paths).toContain('M40 240H440');
    expect(geometry.paths).toContain('M40 290H440');
    expect(geometry.paths).toContain('M240 40V240M240 290V490');
    expect(geometry.labels).toEqual([{ text: '楚 河', y: '274' }, { text: '漢 界', y: '274' }]);
    await page.getByRole('button', { name: 'Close tutorial' }).click();
  }
});

test('tutorial practice moves the piece and restores each exercise when revisited', async ({ page }) => {
  await open(page);
  await openTutorial(page);
  const savedGame = await page.evaluate(() => localStorage.getItem('xiangqi-solo'));
  const dialog = page.locator('app-tutorial');
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  const back = dialog.getByRole('button', { name: 'Back', exact: true });
  const square = (coord: string) => dialog.locator(`[data-square="${coord}"]`);

  await next.click();
  await next.click();
  await square('e5').click();
  await expect(next).toBeDisabled();
  await expect(square('e1')).toHaveAttribute('aria-label', 'e1 Red Chariot');
  await square('e1').click();
  await square('d1').click();
  await expect(next).toBeDisabled();
  await square('e5').click();
  await expect(square('e1')).toHaveAttribute('aria-label', 'e1 empty');
  await expect(square('e5')).toHaveAttribute('aria-label', 'e5 Red Chariot');
  await expect(square('e5').locator('svg text')).toHaveText('車');
  await expect(square('e5')).not.toHaveClass(/legal/);
  await expect(next).toBeEnabled();

  await next.click();
  await back.click();
  await expect(square('e1')).toHaveAttribute('aria-label', 'e1 Red Chariot');
  await expect(square('e5')).toHaveAttribute('aria-label', 'e5 empty');
  await expect(next).toBeDisabled();
  await square('e1').click();
  await expect(square('e5')).toHaveAttribute('aria-label', 'e5 empty, legal destination');
  await square('e5').click();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Use the Horse carefully' })).toBeVisible();
  await square('e1').click();
  await square('g2').click();
  await next.click();

  await expect(square('e5')).toHaveAttribute('aria-label', 'e5 Black Chariot');
  await square('e1').click();
  await expect(square('e5')).toHaveAttribute('aria-label', 'e5 Black Chariot, legal destination');
  await square('e5').click();
  await expect(square('e1')).toHaveAttribute('aria-label', 'e1 empty');
  await expect(square('e5')).toHaveAttribute('aria-label', 'e5 Red Cannon');
  await expect(square('e3')).toHaveAttribute('aria-label', 'e3 Cannon screen');
  await expect(square('e5').locator('svg text')).toHaveText('炮');
  await expect(next).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem('xiangqi-solo'))).toBe(savedGame);
});

test('tutorial piece glyphs fit inside their discs on desktop and mobile', async ({ page }) => {
  for (const viewport of [{ width: 1100, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await open(page);
    await openTutorial(page);
    const dialog = page.locator('app-tutorial');
    const practiceMoves = new Map<number, [string, string]>([
      [2, ['e1', 'e5']], [3, ['e1', 'g2']], [4, ['e1', 'e5']],
      [5, ['c0', 'e2']], [6, ['d0', 'e1']],
    ]);
    for (let step = 0; step < 7; step++) {
      const pieces = await dialog.locator('app-chess-piece svg').evaluateAll(svgs => svgs.map(svg => {
        const text = svg.querySelector('text')!;
        const disc = svg.querySelectorAll('circle')[2];
        const bounds = text.getBBox();
        const cx = Number(disc.getAttribute('cx')), cy = Number(disc.getAttribute('cy'));
        const radius = Number(disc.getAttribute('r'));
        const maxDistance = Math.max(...[bounds.x, bounds.x + bounds.width].flatMap(x =>
          [bounds.y, bounds.y + bounds.height].map(y => Math.hypot(x - cx, y - cy))));
        return { glyph: text.textContent, maxDistance, radius };
      }));
      expect(pieces.length).toBeGreaterThan(0);
      for (const piece of pieces) {
        expect(piece.maxDistance, `${piece.glyph} should fit inside its disc`).toBeLessThan(piece.radius);
      }
      const move = practiceMoves.get(step);
      if (move) {
        await dialog.locator(`[data-square="${move[0]}"]`).click();
        await dialog.locator(`[data-square="${move[1]}"]`).click();
      }
      await dialog.getByRole('button', { name: 'Next', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Close tutorial' }).click();
  }
});

test('new computer games put Black at the bottom and let Red move first', async ({ page }) => {
  await open(page);
  await startComputer(page);
  await expect(page.locator('.moves li:not(.empty)')).toHaveCount(1, { timeout: 10000 });
  await expect(page.locator('.moves li').first()).toContainText('Red');
  await expect(page.locator('.player-bar').last()).toContainText('BLACK');
  await expect(page.locator('.game-panel h2[aria-live]')).toContainText('Black to move');
  const positions = await page.evaluate(() => {
    const red = document.querySelector('[data-square="e0"]')!.getBoundingClientRect();
    const black = document.querySelector('[data-square="e9"]')!.getBoundingClientRect();
    return { red: red.y, black: black.y };
  });
  expect(positions.black).toBeGreaterThan(positions.red);

  await page.getByRole('button', { name: 'Game settings' }).click();
  await expect(page.getByLabel('Your side')).toHaveValue('black');
  page.once('dialog', dialog => dialog.accept());
  await page.getByLabel('Your side').selectOption('red');
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await expect(page.locator('.player-bar').last()).toContainText('RED');
  await expect(page.locator('.game-panel h2[aria-live]')).toContainText('Red to move');
  await expect(page.locator('.moves li:not(.empty)')).toHaveCount(0);
});

test('computer play uses the worker, restores history, and remains usable on mobile', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await useRedSide(page);
  await open(page);
  await startComputer(page);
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
  await startComputer(page);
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
  await startComputer(page);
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
  await startComputer(page);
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
  await startComputer(page);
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
  await startComputer(page);
  await expect(red.getByRole('img')).toHaveCount(1);
  await expect(black.getByRole('img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Take back', exact: true }).click();
  await expect(page.locator('.captured-pieces')).toHaveCount(0);
});

test('two browser tabs can play a duel and restore it', async ({ context, page }) => {
  const peer = await context.newPage();
  await useRedSide(page);
  await monitorSounds(page); await monitorSounds(peer);
  await open(page); await open(peer);
  await expect(page.getByRole('heading', { name: 'Connected peers' })).toBeVisible();
  await mode(page, true);
  await expect(page.getByRole('heading', { name: 'Connected peers' })).toBeVisible();
  await page.getByRole('button', { name: 'Versus computer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Make myself available' })).toHaveCount(0);
  const peerMenu = page.locator('.peer-list details').first();
  await expect(peerMenu).toBeVisible();
  await peerMenu.locator('summary').click({ button: 'right' });
  await peerMenu.getByRole('button', { name: 'Invite to 1-on-1 match' }).click();
  const outgoing = page.locator('.invitation-toast').filter({ hasText: 'Awaiting response' });
  const incoming = peer.locator('.invitation-toast').filter({ hasText: 'invited you' });
  await expect(outgoing).toBeVisible();
  await expect(incoming).toBeVisible();
  expect(await peer.locator('.invitation-toasts').evaluate(element => getComputedStyle(element).position)).toBe('fixed');
  await expect(peer.locator('.connected-peers .invitation-toast')).toHaveCount(0);
  await incoming.getByRole('button', { name: /Dismiss invitation from/ }).click();
  await expect(incoming).toHaveCount(0);
  await peer.getByRole('button', { name: 'Review invitations (1)' }).click();
  await expect(incoming).toBeVisible();
  await peer.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(incoming).toHaveCount(0);
  await expect(outgoing).toHaveCount(0);
  await expect(page.locator('.board')).toBeVisible();
  await expect(peer.locator('.board')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Connected peers' })).toBeVisible();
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
  await peer.locator('.room-list > button').first().click();
  await selectMatch(peer);
  await expect(peer.locator('.moves li')).toHaveCount(2);
  expect(await soundStarts(peer)).toBe(0);
  await expect(peer.locator('.move-path')).toHaveCount(2);
  peer.on('dialog', dialog => dialog.accept());
  await peer.getByRole('button', { name: /Match options/ }).click();
  await peer.getByRole('button', { name: 'Resign', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Red wins', exact: true })).toBeVisible();
});

test('a dismissed sent invitation shows a new toast when declined', async ({ context, page }) => {
  const peer = await context.newPage();
  await open(page); await open(peer);
  const peerMenu = page.locator('.peer-list details').first();
  await expect(peerMenu).toBeVisible();
  await peerMenu.locator('summary').click({ button: 'right' });
  await peerMenu.getByRole('button', { name: 'Invite to 1-on-1 match' }).click();
  const outgoing = page.locator('.invitation-toast');
  await expect(outgoing).toContainText('Awaiting response');
  await outgoing.getByRole('button', { name: /Dismiss invitation to/ }).click();
  await expect(outgoing).toHaveCount(0);
  await peer.locator('.invitation-toast').getByRole('button', { name: 'Decline' }).click();
  await expect(outgoing).toContainText('Declined');
  await outgoing.getByRole('button', { name: /Dismiss invitation to/ }).click();
  await expect(outgoing).toHaveCount(0);
});

test('Webxdc peers play and restore a match without host echoing their own updates', async ({ context, page }) => {
  const peer = await context.newPage();
  for (const [tab, id, name, asynchronous] of [
    [page, 'alice', 'Alice', false], [peer, 'bob', 'Bob', true],
  ] as const) {
    await tab.addInitScript(({ id, name, asynchronous }) => {
      const channel = new BroadcastChannel('no-echo-realtime');
      Object.assign(window, { webxdc: {
        selfAddr: id, selfName: name, sendUpdateInterval: 10_000,
        setUpdateListener: async (listener: (update: { payload: unknown }) => void) => {
          const history: unknown[] = JSON.parse(localStorage.getItem('no-echo-history') ?? '[]');
          for (const payload of history) listener({ payload });
        },
        sendUpdate: ({ payload }: { payload: unknown }) => {
          const history: unknown[] = JSON.parse(localStorage.getItem('no-echo-history') ?? '[]');
          history.push(payload);
          localStorage.setItem('no-echo-history', JSON.stringify(history));
          if (asynchronous) return Promise.resolve();
        },
        joinRealtimeChannel: () => ({
          setListener: (listener: (data: Uint8Array) => void) => { channel.onmessage = event => listener(event.data); },
          send: (data: Uint8Array) => channel.postMessage(data),
          leave: () => channel.close(),
        }),
      } });
    }, { id, name, asynchronous });
  }
  await open(page); await open(peer);
  const peerMenu = page.locator('.peer-list details').filter({ hasText: 'Bob' });
  await expect(peerMenu).toBeVisible();
  await peerMenu.locator('summary').click({ button: 'right' });
  await peerMenu.getByRole('button', { name: 'Invite to 1-on-1 match' }).click();
  await peer.locator('.invitation-toast').getByRole('button', { name: 'Accept' }).click();
  await expect(page.locator('.board')).toBeVisible();
  await expect(peer.locator('.board')).toBeVisible();
  await expect(page.getByText('Waiting for chat confirmation…')).toHaveCount(0);
  await expect(peer.getByText('Waiting for chat confirmation…')).toHaveCount(0);
  await move(page, 'a3', 'a4');
  await expect(peer.locator('.moves li')).toHaveCount(1);
  await peer.reload(); await mode(peer);
  await peer.getByRole('button', { name: /Alice vs Bob/ }).click();
  await selectMatch(peer);
  await expect(peer.locator('.moves li')).toHaveCount(1);
});

test('move sounds distinguish captures, stay silent for hints, and remember mute', async ({ page }) => {
  await useRedSide(page);
  await monitorSounds(page);
  await open(page);
  await startComputer(page);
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
  await startComputer(page);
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
  await expect.poll(() => soundStarts(page)).toBe(2);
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
  await useRedSide(page);
  await open(page);
  await startComputer(page);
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

test('creates tournament rooms by click and Enter without iframe form permission', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { webxdc: {
      selfAddr: 'alice', selfName: 'Alice',
      setUpdateListener: async () => {},
      sendUpdate: () => {},
      joinRealtimeChannel: () => ({ setListener: () => {}, send: () => {}, leave: () => {} }),
    } });
  });
  await page.route('**/sandbox-host', route => route.fulfill({
    contentType: 'text/html',
    body: '<iframe title="App" sandbox="allow-scripts allow-same-origin" src="/" style="width:100%;height:900px"></iframe>',
  }));
  await page.goto('/sandbox-host');
  const app = page.frameLocator('iframe');
  await expect(app.getByText('Loading game and chat history…')).toHaveCount(0);
  await app.getByRole('button', { name: 'Network tournament', exact: true }).click();
  const title = app.getByLabel('Room name');
  await app.getByRole('button', { name: 'Create tournament', exact: true }).click();
  await expect(app.getByText('No rooms yet.', { exact: false })).toBeVisible();
  await title.fill('Click Cup');
  await app.getByRole('button', { name: 'Create tournament', exact: true }).click();
  await expect(app.getByRole('button', { name: /Click Cup 1 players/ })).toHaveCount(1);
  await title.fill('Keyboard Cup');
  await title.press('Enter');
  await expect(app.getByRole('button', { name: /Keyboard Cup 1 players/ })).toHaveCount(1);
  await expect(app.getByRole('heading', { name: 'Keyboard Cup', exact: true })).toBeVisible();
});

test('three-player tournament schedules all pairs and updates standings', async ({ context, page }) => {
  const second = await context.newPage(), third = await context.newPage();
  for (const p of [page, second, third]) { await open(p); await mode(p, true); }
  await create(page, 'River Cup');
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

test('completing a two-player tournament returns both players to the tournament lobby', async ({ context, page }) => {
  const second = await context.newPage();
  for (const p of [page, second]) { await monitorMusic(p); await open(p); await mode(p, true); }
  await create(page, 'Final Cup');
  await join(second, 'Final Cup');
  await expect(page.getByRole('button', { name: /Final Cup 2 players/ })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await selectMatch(page);
  await selectMatch(second);
  const red = await page.getByText('You play red.', { exact: false }).count() ? page : second;
  const black = red === page ? second : page;
  await black.getByRole('button', { name: 'Tournament lobby' }).click();
  const waitingMatch = black.getByRole('button').filter({ hasText: 'Your match' });
  await expect(waitingMatch).not.toContainText('Your turn — opponent moved');
  await move(red, 'a3', 'a4');
  await expect(waitingMatch).toContainText('Your turn — opponent moved');
  await selectMatch(black);
  await move(black, 'a6', 'a5');
  await expect(second.getByRole('button', { name: 'Match options (2)' })).toBeVisible();
  await second.getByRole('button', { name: 'Tournament lobby' }).click();
  await expect(second.locator('app-network-lobby')).toBeVisible();
  await expect(second.getByRole('dialog', { name: 'Rooms & matches' })).toBeHidden();
  await expect(second.getByRole('button', { name: /Final Cup 2 players/ })).toHaveClass(/chosen/);
  await expect(second.getByRole('button').filter({ hasText: 'Your match' })).toContainText('Red to move');
  if (second === red) {
    await expect(second.getByRole('button').filter({ hasText: 'Your match' })).toContainText('Your turn — opponent moved');
  } else {
    await expect(second.getByRole('button').filter({ hasText: 'Your match' })).not.toContainText('Your turn — opponent moved');
  }
  await selectMatch(second);
  await expect(second.getByRole('button', { name: 'Match options (2)' })).toBeVisible();
  await expect(second.locator('[data-square="a5"]')).toHaveClass(/last/);
  second.on('dialog', dialog => dialog.accept());
  await second.getByRole('button', { name: /Match options/ }).click();
  await second.getByRole('button', { name: 'Resign', exact: true }).click();
  for (const p of [page, second]) {
    const lobby = p.locator('app-network-lobby').filter({ hasText: 'Final standings' });
    await expect(lobby).toBeVisible();
    await expect(p.getByRole('dialog', { name: 'Rooms & matches' })).toBeHidden();
    await expect(p.locator('.board')).toHaveCount(0);
    await expect(lobby.getByText('Tournament complete')).toBeVisible();
    await expect(lobby.locator('.tournament-fireworks')).toHaveCount(1);
    await expect(lobby.locator('.tournament-fireworks')).toHaveCSS('pointer-events', 'none');
    await expect.poll(() => p.evaluate(() => window.musicSources.some(source => source.loop))).toBe(true);
    await expect(lobby.getByText(/Tournament winner:/)).toBeVisible();
    await expect(lobby.locator('[aria-label="Tournament winner trophy"]')).toBeVisible();
    await expect(lobby.locator('.turn-alert')).toHaveCount(0);
    await expect(lobby.getByRole('button', { name: /Final Cup 2 players.*Complete/ })).toBeVisible();
  }
  await selectMatch(page);
  await expect(page.locator('.board')).toBeVisible();
  await expect(page.locator('.tournament-fireworks')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.musicStoppedSources.some(source => source.loop))).toBe(true);
  expect(await page.evaluate(() => window.musicStarts)).toBe(2);
});

test('opening the tournament tab discovers and joins an existing room without host history', async ({ context, page }) => {
  async function mockHost(tab: Page, id: string, name: string) {
    await tab.addInitScript(({ id, name }) => {
      const channel = new BroadcastChannel('tournament-discovery-e2e');
      Object.assign(window, { webxdc: {
        selfAddr: id, selfName: name,
        setUpdateListener: async () => {},
        sendUpdate: () => {},
        joinRealtimeChannel: () => ({
          setListener: (listener: (bytes: Uint8Array) => void) => { channel.onmessage = event => listener(event.data); },
          send: (bytes: Uint8Array) => channel.postMessage(bytes),
          leave: () => channel.close(),
        }),
      } });
    }, { id, name });
  }
  await mockHost(page, 'alice', 'Alice');
  await open(page); await mode(page, true); await create(page, 'Discovery Cup');
  await expect(page.getByRole('button', { name: /Discovery Cup 1 players/ })).toBeVisible();
  const second = await context.newPage();
  await mockHost(second, 'bob', 'Bob');
  await open(second); await mode(second, true);
  await expect(second.getByRole('button', { name: /Discovery Cup 1 players.*Open to join/ })).toBeVisible();
  await join(second, 'Discovery Cup');
  await expect(page.getByRole('button', { name: /Discovery Cup 2 players/ })).toBeVisible();
  await expect(second.getByRole('button', { name: /Discovery Cup 2 players/ })).toBeVisible();
});

test('board and match actions fit common phone and desktop viewports', async ({ page }) => {
  for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1365, height: 768 }]) {
    await page.setViewportSize(viewport);
    await open(page);
    await startComputer(page);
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
  await open(page); await mode(page, true);
  await create(page, 'Chat match');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('host-summary'))).toBe('Chinese Chess');
  await expect(page.getByText('Waiting for chat confirmation…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Chat match 1 players/ })).toBeVisible();
  await page.reload(); await mode(page, true);
  await expect(page.getByRole('button', { name: /Chat match 1 players/ })).toBeVisible();
  await expect(page.getByText('Browser demo:', { exact: false })).toHaveCount(0);
});

test('Webxdc sends a targeted invitation and opens the accepted match after confirmation', async ({ page }) => {
  await page.addInitScript(() => {
    type Payload = { id: string; clock: number; player: { id: string; name: string }; type: string; room: string; available?: boolean };
    const alice = { id: 'alice', name: 'Alice' }, bob = { id: 'bob', name: 'Bob' };
    const history: Payload[] = JSON.parse(localStorage.getItem('invite-history') ?? 'null') ?? [
      { id: 'alice-on', clock: 1, player: alice, type: 'availability', room: 'availability', available: true },
      { id: 'bob-on', clock: 2, player: bob, type: 'availability', room: 'availability', available: true },
    ];
    let listener: ((update: { payload: unknown }) => void) | undefined;
    Object.assign(window, { webxdc: {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 0,
      setUpdateListener: async (callback: typeof listener) => {
        listener = callback;
        history.forEach(payload => callback?.({ payload }));
        callback?.({ payload: { app: 'cchess-xdc/1', id: 'bob-presence', type: 'presence',
          from: 'bob', name: 'Bob', session: 'bob-session', ts: Date.now() } });
      },
      sendUpdate: ({ payload, notify }: { payload: Payload; notify?: Record<string, string> }) => {
        history.push(payload);
        localStorage.setItem('invite-history', JSON.stringify(history));
        localStorage.setItem('invite-notify', JSON.stringify(notify));
        setTimeout(() => listener?.({ payload }), 20);
      },
    } });
    window.addEventListener('accept-invite', () => {
      const invite = history.find(event => event.type === 'invite')!;
      const payload = { id: 'accepted', clock: invite.clock + 1, player: bob, type: 'respond',
        room: invite.room, invite: invite.id, accept: true };
      history.push(payload);
      localStorage.setItem('invite-history', JSON.stringify(history));
      listener?.({ payload });
    });
  });
  await open(page); await mode(page);
  const peer = page.locator('.peer-list details').filter({ hasText: 'Bob' });
  await peer.locator('summary').click({ button: 'right' });
  await peer.getByRole('button', { name: 'Invite to 1-on-1 match' }).click();
  await expect(page.getByText('Waiting for chat confirmation…')).toHaveCount(0);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('invite-notify')))!).bob).toContain('Alice');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-invite')));
  await expect(page.locator('.board')).toBeVisible();
  await page.getByRole('button', { name: 'Game settings' }).click();
  await page.getByText('Diagnostic log', { exact: true }).click();
  const log = page.getByLabel('Diagnostic entries');
  await expect(log).toHaveValue(/Network: Sending: type=invite/);
  await expect(log).toHaveValue(/Network: Local acceptance:/);
  await expect(log).toHaveValue(/Network match transition: accepted=true/);
  await page.getByRole('button', { name: 'Close game settings' }).click();
  await page.reload(); await mode(page);
  await page.getByRole('button', { name: /Alice vs Bob/ }).click();
  await selectMatch(page);
});
