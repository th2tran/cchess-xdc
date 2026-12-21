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
  it('offers additional first moves and replies to the horse opening', () => {
    expect(openingMoves([])).toEqual(expect.arrayContaining(['b2c2', 'h2g2', 'b2g2', 'h2c2']));
    expect(openingMoves(['b0c2'])).toEqual(expect.arrayContaining(['c6c5', 'b7c7', 'b9c7', 'h9g7']));
    expect(openingMoves(['h0g2'])).toEqual(expect.arrayContaining(['g6g5', 'h7g7', 'h9g7', 'b9c7']));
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
