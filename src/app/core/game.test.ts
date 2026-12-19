import { describe, expect, it, vi } from 'vitest';
import { Game, levels, square } from './game';

describe('Wukong rules integration', () => {
  it('starts with 32 pieces and 44 legal moves, rejects illegal moves and alternates turns', () => {
    const game = new Game();
    expect(Array.from({ length: 90 }, (_, i) => game.engine.getPiece(square(i % 9, Math.floor(i / 9)))).filter(Boolean)).toHaveLength(32);
    expect(game.legal).toHaveLength(44);
    expect(game.play('a0a5')).toBe(false);
    expect(game.play('a3a4')).toBe(true);
    expect(game.turn).toBe('black');
    expect(game.play('c3c4')).toBe(false);
    expect(game.play('a6a5')).toBe(true);
    expect(game.turn).toBe('red');
  });
  it('records captures only for accepted moves for sound playback', () => {
    const game = new Game();
    expect(game.play('b2b9')).toBe(true);
    expect(game.lastMoveCaptured).toBe(true);
    expect(game.play('a6a5')).toBe(true);
    expect(game.lastMoveCaptured).toBe(false);
    expect(game.play('a0a5')).toBe(false);
    expect(game.lastMoveCaptured).toBe(false);
  });
  it('prevents facing generals and blocked horses', () => {
    const game = new Game('4k4/9/9/9/9/4R4/9/9/9/4K4 w - - 0 1');
    expect(game.legal).not.toContain('e4d4');
    const start = new Game();
    expect(start.legal).not.toContain('b0d1');
  });
  it('scores stalemate as a loss', () => {
    const game = new Game('4k4/3R1R3/9/9/9/9/9/9/9/3K5 b - - 0 1');
    expect(game.check).toBe(false);
    expect(game.result).toBe('red');
  });
  it('draws on the third occurrence, not the second', () => {
    const game = new Game();
    const cycle = ['b0c2', 'b9c7', 'c2b0', 'c7b9'];
    for (const move of cycle) expect(game.play(move)).toBe(true);
    expect(game.result).toBeNull();
    for (const move of cycle) expect(game.play(move)).toBe(true);
    expect(game.result).toBe('draw');
  });
  it('draws at 120 quiet plies but resets the counter for pawn moves', () => {
    const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 119 1';
    const quiet = new Game(fen);
    expect(quiet.play('a0a1')).toBe(true);
    expect(quiet.result).toBe('draw');
    const pawn = new Game(fen);
    expect(pawn.play('a3a4')).toBe(true);
    expect(pawn.engine.getSixty()).toBe(0);
    expect(pawn.result).toBeNull();
  });
  it.each(Object.keys(levels) as (keyof typeof levels)[])('returns a legal move at %s level', level => {
    const game = new Game(undefined, 1);
    const config = levels[level];
    game.engine.setTimeControl({ timeSet: 1, stopTime: Date.now() + config.milliseconds, time: config.milliseconds, stopped: 0 });
    vi.stubGlobal('document', undefined);
    try {
      expect(game.legal).toContain(game.engine.moveToString(game.engine.search(config.depth)));
    } finally { vi.unstubAllGlobals(); }
  }, 10000);
});
