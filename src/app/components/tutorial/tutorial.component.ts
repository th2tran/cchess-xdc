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
  challenge?: {
    hint: string;
    explanation: string;
  };
}

function positionFen(pieces: readonly TutorialPiece[]): string {
  const types: Record<string, string> = {
    '兵': 'P', '卒': 'P', '仕': 'A', '士': 'A', '相': 'B', '象': 'B',
    '馬': 'N', '炮': 'C', '砲': 'C', '車': 'R', '帥': 'K', '將': 'K',
  };
  const position = new Map(pieces.map(piece => {
    const type = types[piece.glyph];
    if (!type) throw new Error(`Unknown tutorial piece: ${piece.glyph}`);
    return [piece.coord, piece.color === 'red' ? type : type.toLowerCase()];
  }));
  const rows = Array.from({ length: 10 }, (_, rank) => {
    let row = '', empty = 0;
    for (const file of 'abcdefghi') {
      const piece = position.get(`${file}${9 - rank}`);
      if (piece) {
        if (empty) row += empty;
        row += piece;
        empty = 0;
      } else {
        empty++;
      }
    }
    return row + (empty || '');
  });
  return `${rows.join('/')} w - - 0 1`;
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
  feedback = '';
  hintVisible = false;
  destinations: readonly string[] = [];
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
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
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
        'A piece on the first adjacent square blocks the move. The Soldier blocks the two moves toward rank 3.',
        'Move the Horse to g2 instead.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e1', glyph: '馬', color: 'red', name: 'Red Horse' },
        { coord: 'e2', glyph: '兵', color: 'red', name: 'Blocking Soldier' },
      ],
      source: 'e1',
      destinations: ['g2'],
      practice: 'Move around the blocked leg',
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
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e1', glyph: '炮', color: 'red', name: 'Red Cannon' },
        { coord: 'e3', glyph: '卒', color: 'black', name: 'Cannon screen' },
        { coord: 'e5', glyph: '車', color: 'black', name: 'Black Chariot' },
      ],
      source: 'e1',
      destinations: ['e5'],
      practice: 'Capture with the Cannon',
    },
    {
      title: 'Move an Elephant',
      label: 'PRACTICE · ELEPHANT',
      body: [
        'Elephants move exactly two squares diagonally. They cannot cross the river or jump over the middle square.',
        'Move the Elephant from c0 to e2.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'c0', glyph: '相', color: 'red', name: 'Red Elephant' },
      ],
      source: 'c0',
      destinations: ['e2'],
      practice: 'Move the Elephant',
    },
    {
      title: 'Move an Advisor',
      label: 'PRACTICE · ADVISOR',
      body: [
        'Advisors move one square diagonally and must stay inside their palace.',
        'Move the Advisor from d0 to e1.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'd0', glyph: '仕', color: 'red', name: 'Red Advisor' },
      ],
      source: 'd0',
      destinations: ['e1'],
      practice: 'Move the Advisor',
    },
    {
      title: 'Advance a Soldier',
      label: 'PRACTICE · SOLDIER',
      body: [
        'Soldiers move one square forward and cannot move backward. Before crossing the river, they cannot move sideways.',
        'Advance the Soldier from e3 to e4.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e3', glyph: '兵', color: 'red', name: 'Red Soldier' },
      ],
      source: 'e3',
      destinations: ['e4'],
      practice: 'Advance the Soldier',
    },
    {
      title: 'Cross the river',
      label: 'PRACTICE · SOLDIER',
      body: [
        'After crossing the river, a Soldier may also move one square sideways.',
        'Move the crossed Soldier from e5 to f5.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e5', glyph: '兵', color: 'red', name: 'Red Soldier' },
      ],
      source: 'e5',
      destinations: ['f5'],
      practice: 'Move sideways',
    },
    {
      title: 'Move the General',
      label: 'PRACTICE · GENERAL',
      body: [
        'The General moves one square horizontally or vertically and must stay inside the palace.',
        'Move the General from e0 to d0.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'f9', glyph: '將', color: 'black', name: 'Black General' },
      ],
      source: 'e0',
      destinations: ['d0'],
      practice: 'Move the General',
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
      title: 'Find the best move: answer check',
      label: 'CHALLENGE 1 OF 4',
      body: [
        'Red is in check from the black Chariot. Capture the attacker to save the General and win the Chariot.',
        'Select a red piece to see its legal moves. Use the hint if you need help finding the answer.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'a3', glyph: '車', color: 'red', name: 'Red Chariot' },
        { coord: 'e3', glyph: '車', color: 'black', name: 'Black Chariot' },
      ],
      source: 'a3',
      destinations: ['e3'],
      practice: 'Find the move',
      challenge: {
        hint: 'Can your Chariot capture the checking piece along the third rank?',
        explanation: 'The Chariot captures the attacker on e3, removing the check and winning material.',
      },
    },
    {
      title: 'Find the best move: Cannon capture',
      label: 'CHALLENGE 2 OF 4',
      body: [
        'Red to move. Win the undefended black Chariot using the Soldier as a screen.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e1', glyph: '炮', color: 'red', name: 'Red Cannon' },
        { coord: 'e3', glyph: '兵', color: 'red', name: 'Red Soldier' },
        { coord: 'e7', glyph: '車', color: 'black', name: 'Black Chariot' },
      ],
      source: 'e1',
      destinations: ['e7'],
      practice: 'Find the move',
      challenge: {
        hint: 'A Cannon needs exactly one screen to capture.',
        explanation: 'The Cannon jumps over the Soldier and captures the Chariot on e7.',
      },
    },
    {
      title: 'Find the best move: Horse capture',
      label: 'CHALLENGE 3 OF 4',
      body: [
        'Red to move. Capture the undefended black Chariot with the Horse.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'd9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e3', glyph: '馬', color: 'red', name: 'Red Horse' },
        { coord: 'd5', glyph: '車', color: 'black', name: 'Black Chariot' },
      ],
      source: 'e3',
      destinations: ['d5'],
      practice: 'Find the move',
      challenge: {
        hint: 'The Horse goes forward first, then diagonally.',
        explanation: 'The Horse reaches d5 and captures the Chariot; its first step is not blocked.',
      },
    },
    {
      title: 'Find the best move: checkmate',
      label: 'CHALLENGE 4 OF 4',
      body: [
        'Red to move. Find checkmate in one move.',
        'One Chariot can give check while the other controls the General’s escape squares.',
      ],
      pieces: [
        { coord: 'e0', glyph: '帥', color: 'red', name: 'Red General' },
        { coord: 'e9', glyph: '將', color: 'black', name: 'Black General' },
        { coord: 'e4', glyph: '兵', color: 'red', name: 'Red Soldier' },
        { coord: 'a3', glyph: '車', color: 'red', name: 'Red Chariot on a3' },
        { coord: 'b8', glyph: '車', color: 'red', name: 'Red Chariot on b8' },
      ],
      source: 'a3',
      destinations: ['a9'],
      practice: 'Find checkmate in one',
      challenge: {
        hint: 'Move the a3 Chariot to the General’s rank.',
        explanation: 'The Chariot on a9 checks along the rank; the Chariot on b8 covers both palace escapes.',
      },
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
    if (this.pieceMap.get(coord)?.color === 'red') {
      if (!this.step.challenge && coord !== this.step.source) {
        this.feedback = 'Select the piece named in the lesson.';
        return;
      }
      this.selected = coord;
      this.destinations = new Game(positionFen(this.step.pieces)).legal
        .filter(move => move.startsWith(coord)).map(move => move.slice(2));
      this.feedback = '';
      return;
    }
    if (!this.selected) {
      this.feedback = this.step.challenge ? 'Select a red piece first.' : 'Select the piece named in the lesson first.';
      return;
    }
    if (this.selected === this.step.source && this.step.destinations?.includes(coord)) {
      const piece = this.pieceMap.get(this.selected);
      if (!piece) throw new Error('Tutorial practice source has no piece.');
      this.movedPiece = { ...piece, coord };
      this.selected = '';
      this.destinations = [];
      this.practiceComplete = true;
      this.feedback = '';
    } else {
      this.feedback = this.step.challenge
        ? 'Not the move for this objective. Try again or use the hint.'
        : 'Try the destination named in the lesson.';
    }
  }

  get hint(): string {
    return this.hintVisible && !this.practiceComplete && this.step.source && this.step.destinations?.[0]
      ? this.step.source + this.step.destinations[0] : '';
  }

  finish(): void {
    this.close.emit();
  }

  private resetPractice(): void {
    this.selected = '';
    this.destinations = [];
    this.practiceComplete = false;
    this.feedback = '';
    this.hintVisible = false;
    this.movedPiece = undefined;
  }
}
