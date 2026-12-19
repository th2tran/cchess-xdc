import { Game, type Level } from './game';
import { searchMove } from './engine-search';

interface Request { id: number; moves: string[]; level: Level; purpose: 'move' | 'hint' }
declare const self: DedicatedWorkerGlobalScope;
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    const game = new Game(undefined, 4);
    for (const move of data.moves) {
      if (!game.play(move)) throw new Error('Invalid engine move history');
    }
    const move = searchMove(game, data.level, data.purpose);
    self.postMessage({ id: data.id, move });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
