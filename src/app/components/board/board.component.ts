import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Game, coordinate, square, type Side } from '../../core/game';
import { ChessPieceComponent, pieceGlyphs, pieceNames } from '../chess-piece/chess-piece.component';

export interface BoardPiece {
  glyph: string;
  color: Side;
  name: string;
}

@Component({
  selector: 'app-board', standalone: true, templateUrl: './board.component.html',
  styleUrl: './board.component.scss', imports: [ChessPieceComponent],
  changeDetection: ChangeDetectionStrategy.Default,
})
export class BoardComponent {
  readonly game = input.required<Game>();
  readonly selected = input('');
  readonly flipped = input(false);
  readonly hint = input('');
  readonly position = input<ReadonlyMap<string, BoardPiece>>();
  readonly destinations = input<readonly string[]>([]);
  readonly source = input('');
  readonly squareSelected = output<string>();
  readonly files = Array.from({ length: 9 }, (_, i) => i);
  readonly rows = Array.from({ length: 10 }, (_, i) => i);
  readonly positionMarks = [2, 3, 6, 7].flatMap(rank =>
    (rank === 2 || rank === 7 ? [1, 7] : [0, 2, 4, 6, 8]).map(file => {
      const x = 40 + file * 50, y = 40 + rank * 50;
      const path = [-1, 1].flatMap(sx => {
        if ((file === 0 && sx === -1) || (file === 8 && sx === 1)) return [];
        return [-1, 1].map(sy => `M${x + sx * 11} ${y + sy * 5}H${x + sx * 5}V${y + sy * 11}`);
      }).join('');
      return { id: `${file}:${rank}`, path };
    }));

  get lastMovePaths() {
    if (this.position()) return [];
    const moves = this.game().moves;
    return ([0, 1] as const).flatMap(parity => {
      let index = moves.length - 1;
      if (index % 2 !== parity) index--;
      const move = moves[index];
      if (!move) return [];
      const source = this.point(move.slice(0, 2)), target = this.point(move.slice(2));
      const dx = target.x - source.x, dy = target.y - source.y;
      const length = Math.hypot(dx, dy);
      const ux = dx / length, uy = dy / length;
      // Stop outside the destination piece so the arrowhead remains visible.
      const tip = { x: target.x - ux * 26, y: target.y - uy * 26 };
      const base = { x: tip.x - ux * 9, y: tip.y - uy * 9 };
      return [{
        side: parity === 0 ? 'red' : 'black', move, source,
        line: `M${source.x} ${source.y}L${base.x} ${base.y}`,
        arrowhead: `${tip.x},${tip.y} ${base.x - uy * 5},${base.y + ux * 5} ${base.x + uy * 5},${base.y - ux * 5}`,
      }];
    });
  }
  get boardLabel(): string {
    return 'Xiangqi board' + this.lastMovePaths.map(p => `. ${p.side} last move: ${p.move.slice(0, 2)} to ${p.move.slice(2)}`).join('');
  }
  private point(coord: string): { x: number; y: number } {
    const file = 'abcdefghi'.indexOf(coord[0]), rank = 9 - Number(coord[1]);
    return { x: 40 + (this.flipped() ? 8 - file : file) * 50, y: 40 + (this.flipped() ? 9 - rank : rank) * 50 };
  }
  get cells() {
    const game = this.game(), selected = this.selected(), flipped = this.flipped(), position = this.position();
    const legal = position ? this.destinations() : selected ? game.legal.filter(m => m.startsWith(selected)).map(m => m.slice(2)) : [];
    const last = game.moves.at(-1);
    return Array.from({ length: 90 }, (_, i) => {
      const f = i % 9, r = Math.floor(i / 9);
      const coord = coordinate(flipped ? 8 - f : f, flipped ? 9 - r : r);
      const pieceId = position ? 0 : game.engine.getPiece(square(flipped ? 8 - f : f, flipped ? 9 - r : r));
      const tutorialPiece = position?.get(coord);
      const piece = position ? !!tutorialPiece : !!pieceId;
      const color: Side = tutorialPiece?.color ?? (pieceId > 7 ? 'black' : 'red'), isLegal = legal.includes(coord);
      const hinted = this.hint().length === 4 && (this.hint().slice(0, 2) === coord || this.hint().slice(2) === coord);
      const checkmated = (pieceId === 7 && game.checkmatedSide === 'red') || (pieceId === 14 && game.checkmatedSide === 'black');
      const name = tutorialPiece?.name ?? `${color} ${pieceNames[pieceId]}`;
      return { coord, glyph: tutorialPiece?.glyph ?? pieceGlyphs[pieceId], piece, legal: isLegal, last: !position && !!last?.includes(coord),
        selected: coord === selected || coord === this.source(), hinted, checkmated, color, left: (40 + f * 50) / 480 * 100,
        top: (40 + r * 50) / 530 * 100,
        label: `${coord}${piece ? ` ${name}` : ' empty'}${isLegal ? ', legal destination' : ''}${hinted ? ', suggested move' : ''}${checkmated ? ', checkmated' : ''}` };
    });
  }
  fileLabel(f: number): string { return 'abcdefghi'[this.flipped() ? 8 - f : f]; }
  rankLabel(r: number): number { return this.flipped() ? r : 9 - r; }
}
