export interface Wukong {
  START_FEN: string;
  setBoard(fen: string): void;
  getPiece(square: number): number;
  getSide(): number;
  getSixty(): number;
  inCheck(color: number): number;
  generateLegalMoves(): { move: number; score: number }[];
  moveToString(move: number): string;
  getCaptureFlag(move: number): number;
  makeMove(move: number): void;
  takeBack(): void;
  resetSearchPly(): void;
  setTimeControl(control: { timeSet: number; stopTime: number; stopped: number; time: number }): void;
  search(depth: number, rootMoves?: number[], variationMargin?: number): number;
}
export function Engine(hashMb?: number): Wukong;
