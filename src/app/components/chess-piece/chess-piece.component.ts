import { Component, input } from '@angular/core';
import { type Side } from '../../core/game';

export const pieceGlyphs = ['', '兵', '仕', '相', '馬', '炮', '車', '帥', '卒', '士', '象', '馬', '砲', '車', '將'];
export const pieceNames = ['', 'Pawn', 'Advisor', 'Elephant', 'Horse', 'Cannon', 'Chariot', 'General', 'Pawn', 'Advisor', 'Elephant', 'Horse', 'Cannon', 'Chariot', 'General'];

@Component({
  selector: 'app-chess-piece',
  standalone: true,
  template: `
    <svg viewBox="0 0 100 100" aria-hidden="true" [class.red]="side() === 'red'">
      <circle cx="50" cy="52" r="47" fill="#bc8d55" />
      <circle cx="50" cy="48" r="46" fill="#ebcd99" />
      <circle cx="50" cy="47" r="41" fill="#fff0cd" stroke="#d1a46b" stroke-width="1.5" />
      <circle cx="50" cy="47" r="36" fill="none" stroke="currentColor" stroke-width="2" />
      <circle cx="50" cy="47" r="32.5" fill="none" stroke="currentColor" stroke-width=".75" opacity=".5" />
      <text class="piece-glyph" x="50" y="49" text-anchor="middle" dominant-baseline="central">{{ glyph() }}</text>
    </svg>
  `,
  styles: `
    :host { display: block; width: 100%; height: 100%; pointer-events: none; }
    svg { display: block; width: 100%; height: 100%; color: #24201c; }
    svg.red { color: #ad3027; }
    svg .piece-glyph {
      font: 600 var(--piece-glyph-size, 49px) "Noto Serif CJK SC", "Songti SC", "SimSun", serif;
      fill: currentColor;
    }
  `,
})
export class ChessPieceComponent {
  readonly glyph = input.required<string>();
  readonly side = input.required<Side>();
}
