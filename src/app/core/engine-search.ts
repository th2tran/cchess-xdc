import { Game, levels, type Level } from './game';

const hintVariationMargin = 15; // Half of Wukong's pawn value.

export function searchMove(game: Game, level: Level, purpose: 'move' | 'hint'): string {
  if (game.result) throw new Error('This game has already ended');
  const excluded = new Set(purpose === 'hint' ? game.perpetualCheckMoves : []);
  game.engine.resetSearchPly();
  const candidates = game.engine.generateLegalMoves().filter(({ move }) =>
    !excluded.has(game.engine.moveToString(move)));
  if (!candidates.length) throw new Error(purpose === 'hint'
    ? 'No hint can avoid perpetual check in this position.'
    : 'This game has no legal moves.');
  const { depth, milliseconds } = levels[level];
  game.engine.setTimeControl({ timeSet: 1, stopTime: Date.now() + milliseconds, stopped: 0, time: milliseconds });
  const move = game.engine.moveToString(purpose === 'hint'
    ? game.engine.search(depth, candidates.map(candidate => candidate.move), hintVariationMargin)
    : game.engine.search(depth, undefined));
  if (!game.legal.includes(move)) throw new Error('Wukong returned an illegal move');
  if (excluded.has(move)) throw new Error('Wukong returned a perpetual-check hint');
  return move;
}
