import { Component, output } from '@angular/core';
import { Game } from '../../core/game';
import { GameScreenComponent } from '../game-screen/game-screen.component';

interface TutorialPiece {
  coord: string;
  glyph: string;
  color: 'red' | 'black';
  name: string;
}

interface TutorialStep {
  title: string;
  label: string;
  body: string[];
  pieces: TutorialPiece[];
  source?: string;
  destinations?: string[];
  practice?: string;
}

@Component({
  selector: 'app-tutorial',
  standalone: true,
  templateUrl: './tutorial.component.html',
  styleUrl: './tutorial.component.scss',
  imports: [GameScreenComponent],
})
export class TutorialComponent {
  readonly close = output<void>();
  readonly game = new Game();
  index = 0;
  selected = '';
  practiceComplete = false;
  private movedPiece?: TutorialPiece;

  readonly steps: TutorialStep[] = [
    {
      title: 'Welcome to Xiangqi',
      label: 'THE AIM',
      body: [
        'Red moves first. Two armies face each other across the river.',
        'The goal is to checkmate or stalemate the opposing General. A player with no legal move loses.',
      ],
      pieces: [
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd3', glyph: '兵', color: 'red', name: 'Red Soldier' },
        { coord: 'f6', glyph: '卒', color: 'black', name: 'Black Soldier' },
      ],
    },
    {
      title: 'Read the board',
      label: 'BOARD LAYOUT',
      body: [
        'The 9-file by 10-rank board has a river through the middle.',
        'Each 3-by-3 palace is marked with crossing diagonal lines. Captured pieces appear beside the board.',
        'Select a piece, then select a highlighted destination to move.',
      ],
      pieces: [
        { coord: 'e9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'a9', glyph: '車', color: 'black', name: 'Black Chariot' },
        { coord: 'a0', glyph: '車', color: 'red', name: 'Red Chariot' },
      ],
    },
    {
      title: 'Move a Chariot',
      label: 'PRACTICE · CHARIOT',
      body: [
        'The Chariot moves any number of empty squares horizontally or vertically.',
        'It cannot jump over another piece.',
        'Select the red Chariot, then move it to e5.',
      ],
      pieces: [
        { coord: 'e1', glyph: '車', color: 'red', name: 'Red Chariot' },
        { coord: 'h1', glyph: '兵', color: 'red', name: 'Blocking Soldier' },
      ],
      source: 'e1',
      destinations: ['e5'],
      practice: 'Move the Chariot',
    },
    {
      title: 'Use the Horse carefully',
      label: 'PIECE MOVEMENT',
      body: [
        'The Horse moves one square horizontally or vertically, then one square diagonally.',
        'A piece on the first adjacent square blocks the move.',
        'Practice target squares are highlighted in green.',
      ],
      pieces: [
        { coord: 'e1', glyph: '馬', color: 'red', name: 'Red Horse' },
      ],
      source: 'e1',
      destinations: ['c0', 'g0', 'c2', 'g2', 'd3', 'f3'],
    },
    {
      title: 'Capture with a Cannon',
      label: 'PRACTICE · CANNON',
      body: [
        'The Cannon moves like a Chariot without a capture.',
        'To capture, it must jump over exactly one piece, called the screen.',
        'Select the red Cannon, then capture the black piece at e5.',
      ],
      pieces: [
        { coord: 'e1', glyph: '炮', color: 'red', name: 'Red Cannon' },
        { coord: 'e3', glyph: '卒', color: 'black', name: 'Cannon screen' },
        { coord: 'e5', glyph: '車', color: 'black', name: 'Black Chariot' },
      ],
      source: 'e1',
      destinations: ['e5'],
      practice: 'Capture with the Cannon',
    },
    {
      title: 'Elephants, Advisors, and Soldiers',
      label: 'THE OTHER PIECES',
      body: [
        'Elephants move two diagonals and cannot cross the river or jump over the middle square.',
        'Advisors move one diagonal inside the palace.',
        'Soldiers move forward; after crossing the river they may also move sideways.',
      ],
      pieces: [
        { coord: 'c0', glyph: '相', color: 'red', name: 'Red Elephant' },
        { coord: 'd0', glyph: '仕', color: 'red', name: 'Red Advisor' },
        { coord: 'e3', glyph: '兵', color: 'red', name: 'Red Soldier' },
      ],
    },
    {
      title: 'Protect the General',
      label: 'CHECK AND CHECKMATE',
      body: [
        'Generals stay inside their palaces and cannot face an opposing General along an open file.',
        'When a General is attacked, answer with escape, capture, or blocking.',
        'A checkmate or stalemate wins the game for the attacking side.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'e9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e2', glyph: '炮', color: 'red', name: 'Red Cannon' },
      ],
    },
    {
      title: 'Know the match controls',
      label: 'GAME OPTIONS',
      body: [
        'Use Move hint for a suggested move, but it never moves automatically.',
        'Take back is available against the computer. Match options includes board flipping and resignation.',
        'The move record lists every ply. Threefold repetition or 120 quiet plies can end a game in a draw.',
      ],
      pieces: [],
    },
  ];

  get step(): TutorialStep {
    return this.steps[this.index];
  }

  get pieceMap(): Map<string, TutorialPiece> {
    const pieces = new Map(this.step.pieces.map(piece => [piece.coord, piece]));
    if (this.movedPiece && this.step.source) {
      pieces.delete(this.step.source);
      pieces.set(this.movedPiece.coord, this.movedPiece);
    }
    return pieces;
  }

  next(): void {
    if (this.step.practice && !this.practiceComplete) return;
    if (this.index < this.steps.length - 1) {
      this.index++;
      this.resetPractice();
    }
  }

  previous(): void {
    if (this.index > 0) {
      this.index--;
      this.resetPractice();
    }
  }

  selectSquare(coord: string): void {
    if (!this.step.practice || this.practiceComplete) return;
    if (coord === this.step.source) {
      this.selected = coord;
      return;
    }
    if (this.selected && this.step.destinations?.includes(coord)) {
      const piece = this.pieceMap.get(this.selected);
      if (!piece) throw new Error('Tutorial practice source has no piece.');
      this.movedPiece = { ...piece, coord };
      this.selected = '';
      this.practiceComplete = true;
    }
  }

  get source(): string {
    return this.practiceComplete ? '' : this.step.source ?? '';
  }

  get destinations(): readonly string[] {
    return this.practiceComplete ? [] : this.step.destinations ?? [];
  }

  finish(): void {
    this.close.emit();
  }

  private resetPractice(): void {
    this.selected = '';
    this.practiceComplete = false;
    this.movedPiece = undefined;
  }
}
