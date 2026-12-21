import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { openingMoves } from './opening-book';

describe('opening book', () => {
  it('matches continuations and their reflections, but not unrelated histories', () => {
    expect(openingMoves(['h2e2', 'h9g7'])).toContain('h0g2');
    expect(openingMoves(['b2e2', 'b9c7'])).toContain('b0c2');
    expect(openingMoves(['a3a4'])).toEqual([]);
    expect(openingMoves(['h2e2', 'h9g7', 'h0g2', 'i9h9', 'c3c4', 'g6g5', 'b0c2', 'b9c7'])).toEqual([]);
  });
  it('contains only legal continuations from the standard starting position', () => {
    const pending: string[][] = [[]];
    while (pending.length) {
      const history = pending.pop()!;
      const game = new Game();
      for (const move of history) expect(game.play(move)).toBe(true);
      for (const move of openingMoves(history)) {
        expect(game.legal).toContain(move);
        pending.push([...history, move]);
      }
    }
  });
});
