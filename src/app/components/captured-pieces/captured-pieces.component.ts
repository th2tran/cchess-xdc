import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { type Side } from '../../core/game';
import { ChessPieceComponent, pieceGlyphs, pieceNames } from '../chess-piece/chess-piece.component';

@Component({
  selector: 'app-captured-pieces', standalone: true, imports: [ChessPieceComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <div class="captured-pieces" role="group" [attr.aria-label]="'Pieces captured by ' + (side() === 'red' ? 'Red' : 'Black')">
      @for (piece of pieces(); track $index) {
        <span role="img" [attr.aria-label]="(piece > 7 ? 'black ' : 'red ') + names[piece]">
          <app-chess-piece [glyph]="glyphs[piece]" [side]="piece > 7 ? 'black' : 'red'" />
        </span>
      }
    </div>
  `,
  styles: `
    :host { display: block; height: 28px; }
    .captured-pieces { display: flex; align-items: center; gap: 2px; height: 100%; }
    span { display: block; flex: 0 1 24px; min-width: 0; aspect-ratio: 1; }
  `,
})
export class CapturedPiecesComponent {
  readonly pieces = input.required<readonly number[]>();
  readonly side = input.required<Side>();
  readonly glyphs = pieceGlyphs;
  readonly names = pieceNames;
}
