import { describe, expect, it, vi } from 'vitest';
import { Game, gameStatus, levels, square } from './game';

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
  it('records enemy captures per side and rebuilds them from history', () => {
    const game = new Game();
    expect(game.captured).toEqual({ red: [], black: [] });
    expect(game.play('b2b9')).toBe(true);
    expect(game.captured).toEqual({ red: [11], black: [] });
    expect(game.play('h7h0')).toBe(true);
    expect(game.captured).toEqual({ red: [11], black: [4] });
    expect(game.play('a0a9')).toBe(false);
    expect(game.captured).toEqual({ red: [11], black: [4] });
    const restored = new Game();
    for (const move of game.moves) expect(restored.play(move)).toBe(true);
    expect(restored.captured).toEqual(game.captured);
    const takenBack = new Game();
    for (const move of game.moves.slice(0, -1)) expect(takenBack.play(move)).toBe(true);
    expect(takenBack.captured).toEqual({ red: [11], black: [] });
  });
  it('retains duplicate captured piece types', () => {
    const game = new Game('4k4/9/9/9/4p4/9/9/r8/N1N6/4K4 b - - 0 1');
    for (const move of ['a2a1', 'e0d0', 'a1c1']) expect(game.play(move)).toBe(true);
    expect(game.captured).toEqual({ red: [], black: [4, 4] });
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
    expect(game.checkmatedSide).toBeNull();
  });
  it.each([
    { loser: 'black', winner: 'red', fen: '4k4/3R1R3/4R4/9/9/9/9/9/9/3K5 w - - 0 1', move: 'e7e8' },
    { loser: 'red', winner: 'black', fen: '3k5/9/9/9/9/9/9/4r4/3r1r3/4K4 b - - 0 1', move: 'e2e1' },
  ])('records checkmate against $loser after a mating move and replay', ({ loser, winner, fen, move }) => {
    const game = new Game(fen);
    expect(game.checkmatedSide).toBeNull();
    expect(game.play(move)).toBe(true);
    expect(game.result).toBe(winner);
    expect(game.checkmatedSide).toBe(loser);
    expect(gameStatus(game)).toContain('Checkmate');
    const restored = new Game(fen);
    for (const move of game.moves) expect(restored.play(move)).toBe(true);
    expect(restored.checkmatedSide).toBe(loser);
    expect(new Game(fen).checkmatedSide).toBeNull();
  });
  it('draws on the third occurrence, not the second', () => {
    const game = new Game();
    const cycle = ['b0c2', 'b9c7', 'c2b0', 'c7b9'];
    for (const move of cycle) expect(game.play(move)).toBe(true);
    expect(game.result).toBeNull();
    for (const move of cycle) expect(game.play(move)).toBe(true);
    expect(game.result).toBe('draw');
  });
  it.each([
    { side: 'red', winner: 'black', fen: '4k4/9/5R3/9/4P4/9/9/9/9/4K4 w - - 0 1', cycle: ['f7e7', 'e9f9', 'e7f7', 'f9e9'] },
    { side: 'black', winner: 'red', fen: '4k4/9/9/9/9/4p4/9/5r3/9/4K4 b - - 0 1', cycle: ['f2e2', 'e0f0', 'e2f2', 'f0e0'] },
  ])('makes $side lose for perpetual check on the third occurrence', ({ side, winner, fen, cycle }) => {
    const game = new Game(fen);
    for (const move of cycle) expect(game.play(move)).toBe(true);
    expect(game.result).toBeNull();
    for (const move of cycle) expect(game.play(move)).toBe(true);
    expect(game.result).toBe(winner);
    expect(game.perpetualCheckBy).toBe(side);
    expect(game.checkmatedSide).toBeNull();
    expect(gameStatus(game)).toContain('Perpetual check');
    expect(game.legal).toEqual([]);
    expect(game.play(cycle[0])).toBe(false);
    const restored = new Game(fen);
    for (const move of game.moves) expect(restored.play(move)).toBe(true);
    expect(restored.result).toBe(winner);
    expect(restored.perpetualCheckBy).toBe(side);
  });
  it('allows three consecutive checks when they do not force a third occurrence', () => {
    const game = new Game('4k4/9/5R3/9/4P4/9/9/9/9/4K4 w - - 0 1');
    for (const move of ['f7e7', 'e9f9', 'e7f7', 'f9e9', 'f7f9']) {
      expect(game.play(move)).toBe(true);
      if (game.turn === 'black') expect(game.check).toBe(true);
    }
    expect(game.result).toBeNull();
    expect(game.perpetualCheckBy).toBeNull();
  });
  it('draws a repetition with intermittent checks rather than penalizing the checker', () => {
    const game = new Game('4k4/9/5R3/9/4P4/9/9/9/9/4K4 w - - 0 1');
    const cycle = ['f7g7', 'e9f9', 'g7f7', 'f9e9'];
    for (const move of [...cycle, ...cycle]) expect(game.play(move)).toBe(true);
    expect(game.result).toBe('draw');
    expect(game.perpetualCheckBy).toBeNull();
  });
  it('prioritizes a perpetual-check loss over the quiet-ply draw', () => {
    const game = new Game('4k4/9/5R3/9/4P4/9/9/9/9/4K4 w - - 112 1');
    const cycle = ['f7e7', 'e9f9', 'e7f7', 'f9e9'];
    for (const move of [...cycle, ...cycle]) expect(game.play(move)).toBe(true);
    expect(game.engine.getSixty()).toBe(120);
    expect(game.result).toBe('black');
  });
  it.each([
    { side: 'red', fen: '4k4/9/5R3/9/4P4/9/9/9/9/4K4 w - - 0 1', cycle: ['f7e7', 'e9f9', 'e7f7', 'f9e9'], continuation: 'f7e7' },
    { side: 'black', fen: '4k4/9/9/9/9/4p4/9/5r3/9/4K4 b - - 0 1', cycle: ['f2e2', 'e0f0', 'e2f2', 'f0e0'], continuation: 'f2e2' },
  ])('identifies $side perpetual-check continuations without changing the game', ({ fen, cycle, continuation }) => {
    const game = new Game(fen);
    for (const move of cycle) expect(game.play(move)).toBe(true);
    const legal = game.legal, quiet = game.engine.getSixty();
    const pieces = Array.from({ length: 90 }, (_, i) => game.engine.getPiece(square(i % 9, Math.floor(i / 9))));
    expect(game.perpetualCheckMoves).toContain(continuation);
    expect(game.perpetualCheckMoves).toContain(continuation);
    expect(game.legal).toEqual(legal);
    expect(game.moves).toEqual(cycle);
    expect(game.engine.getSixty()).toBe(quiet);
    expect(game.result).toBeNull();
    expect(game.captured).toEqual({ red: [], black: [] });
    expect(Array.from({ length: 90 }, (_, i) => game.engine.getPiece(square(i % 9, Math.floor(i / 9))))).toEqual(pieces);
  });
  it('allows checks returning to an old position after the player breaks continuous checking', () => {
    const game = new Game('4k4/9/5R3/9/4P4/9/9/9/9/4K4 w - - 0 1');
    for (const move of ['f7e7', 'e9f9', 'e7f7', 'f9e9', 'f7g7', 'e9f9']) expect(game.play(move)).toBe(true);
    expect(game.legal).toContain('g7f7');
    expect(game.perpetualCheckMoves).not.toContain('g7f7');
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
    for (const name of ['guiScore', 'guiDepth', 'guiPv', 'guiTime']) vi.stubGlobal(name, 0);
    try {
      expect(game.legal).toContain(game.engine.moveToString(game.engine.search(config.depth)));
    } finally { vi.unstubAllGlobals(); }
  }, 10000);
});
