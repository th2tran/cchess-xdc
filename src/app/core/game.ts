import { Engine, type Wukong } from '../../../vendor/wukong.js';

export type Side = 'red' | 'black';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export const levels: Record<Level, { depth: number; milliseconds: number }> = {
  beginner: { depth: 1, milliseconds: 300 },
  intermediate: { depth: 3, milliseconds: 1200 },
  advanced: { depth: 6, milliseconds: 3500 },
};
export const opposite = (side: Side): Side => side === 'red' ? 'black' : 'red';
export function gameStatus(game: Game, thinking = false): string {
  if (game.result === 'draw') return 'Draw';
  if (game.result) return `${game.result === 'red' ? 'Red' : 'Black'} wins`;
  if (thinking) return 'Wukong is thinking…';
  return `${game.turn === 'red' ? 'Red' : 'Black'} to move${game.check ? ' · Check!' : ''}`;
}
export const square = (file: number, rank: number) => 23 + rank * 11 + file;
export const coordinate = (file: number, rank: number) => `${'abcdefghi'[file]}${9 - rank}`;

export class Game {
  readonly engine: Wukong;
  moves: string[] = [];
  lastMoveCaptured = false;
  result: Side | 'draw' | null = null;
  private positions = new Map<string, number>();

  constructor(fen?: string, hashMb = 0) {
    this.engine = Engine(hashMb);
    this.engine.setBoard(fen ?? this.engine.START_FEN);
    this.recordPosition();
    this.updateResult();
  }
  get turn(): Side { return this.engine.getSide() === 0 ? 'red' : 'black'; }
  get check(): boolean { return !!this.engine.inCheck(this.engine.getSide()); }
  get legal(): string[] {
    if (this.result) return [];
    this.engine.resetSearchPly();
    return this.engine.generateLegalMoves().map(({ move }) => this.engine.moveToString(move));
  }
  play(text: string): boolean {
    if (this.result) return false;
    this.engine.resetSearchPly();
    const move = this.engine.generateLegalMoves().find(({ move }) => this.engine.moveToString(move) === text);
    if (!move) return false;
    this.lastMoveCaptured = !!this.engine.getCaptureFlag(move.move);
    this.engine.makeMove(move.move);
    this.engine.resetSearchPly();
    this.moves.push(text);
    const count = this.recordPosition();
    this.updateResult();
    if (!this.result && (count >= 3 || this.engine.getSixty() >= 120)) this.result = 'draw';
    return true;
  }
  private recordPosition(): number {
    const key = Array.from({ length: 90 }, (_, i) => this.engine.getPiece(square(i % 9, Math.floor(i / 9)))).join(',') + this.turn;
    const count = (this.positions.get(key) ?? 0) + 1;
    this.positions.set(key, count);
    return count;
  }
  private updateResult(): void {
    const pieces = Array.from({ length: 90 }, (_, i) => this.engine.getPiece(square(i % 9, Math.floor(i / 9))));
    if (!pieces.includes(7)) this.result = 'black';
    else if (!pieces.includes(14)) this.result = 'red';
    else if (this.legal.length === 0) this.result = opposite(this.turn);
  }
}
