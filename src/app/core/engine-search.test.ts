import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from './game';
import { searchMove } from './engine-search';

describe('perpetual-check-safe hints', () => {
  beforeEach(() => {
    for (const name of ['guiScore', 'guiDepth', 'guiPv', 'guiTime']) vi.stubGlobal(name, 0);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { side: 'red', fen: '4k4/9/5R3/9/4P4/9/9/9/9/4K4 w - - 0 1', cycle: ['f7e7', 'e9f9', 'e7f7', 'f9e9'], continuation: 'f7e7' },
    { side: 'black', fen: '4k4/9/9/9/9/4p4/9/5r3/9/4K4 b - - 0 1', cycle: ['f2e2', 'e0f0', 'e2f2', 'f0e0'], continuation: 'f2e2' },
  ])('uses Advanced search to break a $side checking cycle', ({ fen, cycle, continuation }) => {
    const game = new Game(fen, 1);
    for (const move of cycle) expect(game.play(move)).toBe(true);
    const search = vi.spyOn(game.engine, 'search');
    const hint = searchMove(game, 'advanced', 'hint');
    expect(game.legal).toContain(hint);
    expect(hint).not.toBe(continuation);
    expect(game.perpetualCheckMoves).not.toContain(hint);
    const [depth, candidates] = search.mock.calls[0];
    expect(depth).toBe(6);
    expect(search.mock.calls[0][2]).toBe(15);
    expect(candidates?.map(move => game.engine.moveToString(move))).not.toContain(continuation);
    expect(game.moves).toEqual(cycle);
    expect(game.result).toBeNull();
  }, 10000);
  it('reports when no safe hint exists instead of searching or returning an unsafe move', () => {
    const game = new Game();
    vi.spyOn(game, 'perpetualCheckMoves', 'get').mockReturnValue(game.legal);
    const search = vi.spyOn(game.engine, 'search');
    expect(() => searchMove(game, 'advanced', 'hint')).toThrow('No hint can avoid perpetual check');
    expect(search).not.toHaveBeenCalled();
    expect(game.moves).toEqual([]);
  });
  it('keeps normal computer search unrestricted', () => {
    const game = new Game(undefined, 1);
    const exclusions = vi.spyOn(game, 'perpetualCheckMoves', 'get');
    const search = vi.spyOn(game.engine, 'search');
    const random = vi.spyOn(Math, 'random');
    try {
      expect(game.legal).toContain(searchMove(game, 'beginner', 'move'));
      expect(exclusions).not.toHaveBeenCalled();
      expect(search).toHaveBeenCalledWith(1, undefined);
      expect(random).not.toHaveBeenCalled();
    } finally { random.mockRestore(); }
  });
  it('searches matching opening-book moves for hints', () => {
    const game = new Game(undefined, 1);
    const search = vi.spyOn(game.engine, 'search').mockImplementation((_depth, moves) => moves![0]);
    const hint = searchMove(game, 'advanced', 'hint');
    const candidates = search.mock.calls[0][1]!.map(move => game.engine.moveToString(move));
    expect(game.legal).toContain(hint);
    expect(candidates).toContain('h2e2');
    expect(candidates).toContain('b2e2');
    expect(candidates).toContain('h0g2');
    expect(candidates).not.toContain('a3a4');
    expect(search.mock.calls[0][0]).toBe(6);
  });
  it('searches all safe moves when only one opening-book move is available', () => {
    const game = new Game(undefined, 1);
    for (const move of ['h2e2', 'h9g7']) expect(game.play(move)).toBe(true);
    const excluded = 'a3a4';
    expect(game.legal).toContain(excluded);
    vi.spyOn(game, 'perpetualCheckMoves', 'get').mockReturnValue([excluded]);
    const search = vi.spyOn(game.engine, 'search').mockImplementation((_depth, candidates) => candidates![0]);

    expect(game.legal).toContain(searchMove(game, 'advanced', 'hint'));
    const candidates = search.mock.calls[0][1]!.map(move => game.engine.moveToString(move));
    expect(candidates).toEqual(game.legal.filter(move => move !== excluded));
    expect(candidates).toContain('h0g2');
    expect(candidates).not.toContain(excluded);
  });
  it('can suggest different moves after an opening with one book continuation', () => {
    const games = [new Game(undefined, 1), new Game(undefined, 1)];
    for (const game of games) {
      for (const move of ['h2e2', 'h9g7']) expect(game.play(move)).toBe(true);
    }
    const random = vi.spyOn(Math, 'random');
    try {
      const hints = games.map((game, i) => {
        random.mockReturnValue(i ? 0.999 : 0);
        const hint = searchMove(game, 'beginner', 'hint');
        expect(game.legal).toContain(hint);
        return hint;
      });
      expect(new Set(hints).size).toBe(2);
    } finally { random.mockRestore(); }
  });
  it.each([
    { fen: undefined, moves: ['a3a4'] },
    { fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 1 1', moves: [] },
  ])('searches all safe moves outside the opening book', ({ fen, moves }) => {
    const game = new Game(fen, 1);
    for (const move of moves) expect(game.play(move)).toBe(true);
    const legal = game.legal;
    const search = vi.spyOn(game.engine, 'search').mockImplementation((_depth, candidates) => candidates![0]);
    expect(legal).toContain(searchMove(game, 'beginner', 'hint'));
    expect(search.mock.calls[0][1]!.map(move => game.engine.moveToString(move))).toEqual(legal);
  });
  it('enforces root allowlists across iterative deepening and successive searches', () => {
    const game = new Game(undefined, 1);
    const legal = game.engine.generateLegalMoves();
    for (const text of ['a3a4', 'c3c4']) {
      const move = legal.find(({ move }) => game.engine.moveToString(move) === text)!.move;
      game.engine.setTimeControl({ timeSet: 1, stopTime: Date.now() + 2000, stopped: 0, time: 2000 });
      expect(game.engine.moveToString(game.engine.search(2, [move]))).toBe(text);
    }
    expect(game.moves).toEqual([]);
  });
  it('varies between similarly scored allowed moves without changing the position', () => {
    const game = new Game(undefined, 1);
    const allowed = game.engine.generateLegalMoves()
      .filter(({ move }) => ['a3a4', 'i3i4'].includes(game.engine.moveToString(move)))
      .map(({ move }) => move);
    expect(allowed).toHaveLength(2);
    const random = vi.spyOn(Math, 'random');
    try {
      const hints = [0, 0.999].map(value => {
        random.mockReturnValue(value);
        game.engine.setTimeControl({ timeSet: 1, stopTime: Date.now() + 2000, stopped: 0, time: 2000 });
        return game.engine.moveToString(game.engine.search(2, allowed, 15));
      });
      expect(new Set(hints)).toEqual(new Set(['a3a4', 'i3i4']));
      expect(game.moves).toEqual([]);
    } finally { random.mockRestore(); }
  });
  it.each([0, 0.999])('does not trade an immediate win for a worse hint (random=%s)', randomValue => {
    const game = new Game('4k4/3R1R3/4R4/9/9/9/9/9/9/3K5 w - - 0 1', 1);
    const random = vi.spyOn(Math, 'random').mockReturnValue(randomValue);
    try {
      const hint = searchMove(game, 'advanced', 'hint');
      expect(game.play(hint)).toBe(true);
      expect(game.result).toBe('red');
    } finally { random.mockRestore(); }
  });
});
