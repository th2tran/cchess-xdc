import { Game, levels, type Level } from './game';

interface Request { id: number; moves: string[]; level: Level }
declare const self: DedicatedWorkerGlobalScope;
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    const game = new Game(undefined, 4);
    for (const move of data.moves) {
      if (!game.play(move)) throw new Error('Invalid engine move history');
    }
    if (game.result) throw new Error('This game has already ended');
    const { depth, milliseconds } = levels[data.level];
    game.engine.setTimeControl({ timeSet: 1, stopTime: Date.now() + milliseconds, stopped: 0, time: milliseconds });
    const move = game.engine.moveToString(game.engine.search(depth));
    if (!game.legal.includes(move)) throw new Error('Wukong returned an illegal move');
    self.postMessage({ id: data.id, move });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
