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
  if (game.result) return `${game.result === 'red' ? 'Red' : 'Black'} wins${game.checkmatedSide ? ' · Checkmate' : game.perpetualCheckBy ? ' · Perpetual check' : ''}`;
  if (thinking) return 'Wukong is thinking…';
  return `${game.turn === 'red' ? 'Red' : 'Black'} to move${game.check ? ' · Check!' : ''}`;
}
export const square = (file: number, rank: number) => 23 + rank * 11 + file;
export const coordinate = (file: number, rank: number) => `${'abcdefghi'[file]}${9 - rank}`;

export class Game {
  readonly engine: Wukong;
  readonly startedFromStandardPosition: boolean;
  moves: string[] = [];
  readonly captured: Record<Side, number[]> = { red: [], black: [] };
  lastMoveCaptured = false;
  result: Side | 'draw' | null = null;
  perpetualCheckBy: Side | null = null;
  checkmatedSide: Side | null = null;
  private positions = new Map<string, number[]>();
  private checks: { side: Side; check: boolean }[] = [];

  constructor(fen?: string, hashMb = 0) {
    this.engine = Engine(hashMb);
    this.startedFromStandardPosition = fen === undefined || fen === this.engine.START_FEN;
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
  get perpetualCheckMoves(): string[] {
    if (this.result) return [];
    this.engine.resetSearchPly();
    const side = this.turn;
    return this.engine.generateLegalMoves().flatMap(({ move }) => {
      this.engine.makeMove(move);
      try {
        if (!this.check) return [];
        const occurrences = this.positions.get(this.positionKey());
        const previous = occurrences?.at(-1);
        if (previous === undefined) return [];
        const checks = this.checks.slice(previous).filter(move => move.side === side);
        return checks.every(move => move.check) ? [this.engine.moveToString(move)] : [];
      } finally {
        this.engine.takeBack();
        this.engine.resetSearchPly();
      }
    });
  }
  play(text: string): boolean {
    if (this.result) return false;
    this.engine.resetSearchPly();
    const move = this.engine.generateLegalMoves().find(({ move }) => this.engine.moveToString(move) === text);
    if (!move) return false;
    const side = this.turn;
    this.lastMoveCaptured = !!this.engine.getCaptureFlag(move.move);
    const capturedPiece = this.engine.getPiece(square('abcdefghi'.indexOf(text[2]), 9 - Number(text[3])));
    this.engine.makeMove(move.move);
    this.engine.resetSearchPly();
    this.moves.push(text);
    if (capturedPiece) this.captured[side].push(capturedPiece);
    this.checks.push({ side, check: this.check });
    const occurrences = this.recordPosition();
    this.updateResult();
    if (!this.result && occurrences.length >= 3) {
      const repeatedMoves = this.checks.slice(occurrences[occurrences.length - 3]);
      const checkingSides = (['red', 'black'] as const).filter(side => {
        const moves = repeatedMoves.filter(move => move.side === side);
        return moves.length > 0 && moves.every(move => move.check);
      });
      if (checkingSides.length === 1) {
        this.perpetualCheckBy = checkingSides[0];
        this.result = opposite(this.perpetualCheckBy);
      } else {
        this.result = 'draw';
      }
    }
    if (!this.result && this.engine.getSixty() >= 120) this.result = 'draw';
    return true;
  }
  private recordPosition(): number[] {
    const key = this.positionKey();
    const occurrences = this.positions.get(key) ?? [];
    occurrences.push(this.moves.length);
    this.positions.set(key, occurrences);
    return occurrences;
  }
  private positionKey(): string {
    return Array.from({ length: 90 }, (_, i) => this.engine.getPiece(square(i % 9, Math.floor(i / 9)))).join(',') + this.turn;
  }
  private updateResult(): void {
    const pieces = Array.from({ length: 90 }, (_, i) => this.engine.getPiece(square(i % 9, Math.floor(i / 9))));
    if (!pieces.includes(7)) this.result = 'black';
    else if (!pieces.includes(14)) this.result = 'red';
    else if (this.legal.length === 0) {
      if (this.check) this.checkmatedSide = this.turn;
      this.result = opposite(this.turn);
    }
  }
}
