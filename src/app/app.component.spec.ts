import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppComponent } from './app.component';
import { Game, type Level, type Side } from './core/game';
import { type Event } from './core/network';

class MockWorker {
  static instances: MockWorker[] = [];
  onmessage?: (event: MessageEvent) => void;
  onerror?: (event: ErrorEvent) => void;
  request?: { id: number; moves: string[]; level: Level; purpose: 'move' | 'hint' };
  terminate = vi.fn();
  constructor() { MockWorker.instances.push(this); }
  postMessage(request: NonNullable<MockWorker['request']>) { this.request = request; }
  reply(data: { move?: string; error?: string }) {
    this.onmessage?.(new MessageEvent('message', { data: { id: this.request!.id, ...data } }));
  }
}
async function createApp(side?: Side) {
  const fixture = TestBed.createComponent(AppComponent);
  vi.spyOn(fixture.componentInstance.network, 'init').mockResolvedValue();
  vi.spyOn(fixture.componentInstance.sound, 'unlock').mockResolvedValue();
  vi.spyOn(fixture.componentInstance.sound, 'play').mockResolvedValue();
  if (side) {
    fixture.componentInstance.human = side;
    fixture.componentInstance.flipped = side === 'black';
  }
  await fixture.whenStable();
  return fixture.componentInstance;
}
function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } };
}
describe('computer move hints', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('sessionStorage', memoryStorage());
    MockWorker.instances = [];
    vi.stubGlobal('Worker', MockWorker);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['beginner', 'intermediate', 'advanced'] as const)('uses Advanced hints with %s opponents without changing their difficulty', async level => {
    const app = await createApp('red');
    app.setLevel(level);
    app.requestHint();
    expect(app.hintThinking).toBe(true);
    expect(app.canPlay).toBe(false);
    app.requestHint();
    expect(MockWorker.instances).toHaveLength(1);
    const worker = MockWorker.instances[0];
    expect(worker.request).toMatchObject({ moves: [], level: 'advanced', purpose: 'hint' });
    expect(app.level).toBe(level);
    worker.reply({ move: 'a3a4' });
    expect(app.sound.play).not.toHaveBeenCalled();
    expect(app.hint).toBe('a3a4');
    expect(app.selected).toBe('a3');
    expect(app.local.moves).toEqual([]);
    expect(app.local.turn).toBe('red');
    expect(app.canPlay).toBe(true);
    app.play('a4');
    expect(app.local.moves).toEqual(['a3a4']);
    expect(app.sound.play).toHaveBeenCalledExactlyOnceWith(false, false);
    expect(app.hint).toBe('');
    expect(app.hintThinking).toBe(false);
    expect(app.busy).toBe(true);
    expect(MockWorker.instances[1].request).toMatchObject({ moves: ['a3a4'], level, purpose: 'move' });
  });
  it('disallows hints on the computer turn and in network mode, and discards cancelled replies', async () => {
    const app = await createApp('red');
    app.local.play('a3a4');
    app.requestHint();
    expect(MockWorker.instances).toHaveLength(0);
    app.selectMode('duel');
    app.requestHint();
    expect(MockWorker.instances).toHaveLength(0);
    app.newGame();
    app.selectMode('computer');
    app.requestHint();
    const worker = MockWorker.instances[0];
    app.newGame();
    expect(worker.terminate).toHaveBeenCalled();
    worker.reply({ move: 'a3a4' });
    worker.onerror?.(new ErrorEvent('error', { message: 'Stale worker failure' }));
    expect(app.hint).toBe('');
    expect(app.local.moves).toEqual([]);
    expect(app.busy).toBe(false);
    expect(app.error).toBe('');
  });
  it('surfaces engine failures and illegal suggestions without changing the position', async () => {
    const app = await createApp('red');
    app.requestHint();
    MockWorker.instances[0].reply({ error: 'Search failed' });
    expect(app.error).toContain('Search failed');
    expect(app.canPlay).toBe(true);
    app.requestHint();
    MockWorker.instances[1].reply({ move: 'a0a9' });
    expect(app.error).toContain('invalid move');
    expect(app.hint).toBe('');
    expect(app.local.moves).toEqual([]);
    expect(app.canPlay).toBe(true);
  });
  it('plays sounds for captures and computer replies, but not restored games or takebacks', async () => {
    const app = await createApp('red');
    expect(app.sound.play).not.toHaveBeenCalled();
    app.play('b2'); app.play('b9');
    expect(app.sound.play).toHaveBeenNthCalledWith(1, true, false);
    MockWorker.instances[0].reply({ move: 'a6a5' });
    expect(app.sound.play).toHaveBeenNthCalledWith(2, false, false);
    app.undo();
    expect(app.sound.play).toHaveBeenCalledTimes(2);
    expect(app.local.moves).toEqual([]);
  });
  it('plays the checkmate sequence only for a live mating move', async () => {
    const app = await createApp('red');
    app.local = new Game('4k4/3R1R3/4R4/9/9/9/9/9/9/3K5 w - - 0 1');
    app.play('e7'); app.play('e8');
    expect(app.sound.play).toHaveBeenCalledExactlyOnceWith(false, true);
    app.undo();
    expect(app.sound.play).toHaveBeenCalledTimes(1);
  });
  it('plays the checkmate sequence for a live network match, including spectators', async () => {
    const app = await createApp('red');
    const red = { id: 'red', name: 'Red' }, black = { id: 'black', name: 'Black' };
    const game = new Game('4k4/3R1R3/4R4/9/9/9/9/9/9/3K5 w - - 0 1');
    expect(game.play('e7e8')).toBe(true);
    app.mode = 'duel'; app.roomId = 'room'; app.matchId = 'match';
    app.network.rooms = [{ id: 'room', title: 'Room', kind: 'duel', host: red.id,
      players: [red, black], started: true, matches: [{ id: 'match', red, black, game, head: 'move' }] }];
    const event: Event = { id: 'move', clock: 1, player: red, type: 'move', room: 'room',
      match: 'match', parent: 'start', move: 'e7e8' };
    app['networkChanged'](event);
    expect(app.sound.play).toHaveBeenCalledExactlyOnceWith(false, true);
    app['networkChanged']();
    app['networkChanged']({ ...event, id: 'ignored' });
    expect(app.sound.play).toHaveBeenCalledTimes(1);
  });

  describe('default computer side', () => {
    beforeEach(() => {
      vi.stubGlobal('localStorage', memoryStorage());
      vi.stubGlobal('sessionStorage', memoryStorage());
      MockWorker.instances = [];
      vi.stubGlobal('Worker', MockWorker);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('starts with Black at the bottom and lets the computer play Red first', async () => {
      const app = await createApp();
      expect(app.human).toBe('black');
      expect(app.flipped).toBe(true);
      expect(app.local.turn).toBe('red');
      expect(app.canPlay).toBe(false);
      expect(MockWorker.instances[0].request).toMatchObject({ moves: [], purpose: 'move' });
      MockWorker.instances[0].reply({ move: 'a3a4' });
      expect(app.local.turn).toBe('black');
      expect(app.canPlay).toBe(true);
      app.play('a6'); app.play('a5');
      MockWorker.instances[1].reply({ move: 'c3c4' });
      app.undo();
      expect(app.local.moves).toEqual(['a3a4']);
      expect(app.local.turn).toBe('black');
    });

    it('preserves an existing saved Red side and opening turn', async () => {
      localStorage.setItem('xiangqi-solo', JSON.stringify({ moves: [], result: null, human: 'red', level: 'beginner' }));
      const app = await createApp();
      expect(app.human).toBe('red');
      expect(app.flipped).toBe(false);
      expect(app.local.turn).toBe('red');
      expect(app.canPlay).toBe(true);
      expect(MockWorker.instances).toHaveLength(0);
    });
  });
});
