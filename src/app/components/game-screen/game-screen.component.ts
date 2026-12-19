import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Game, type Side } from '../../core/game';
import { type Mode } from '../../core/network';
import { BoardComponent, type BoardPiece } from '../board/board.component';
import { CapturedPiecesComponent } from '../captured-pieces/captured-pieces.component';
import { MatchPanelComponent, type GameAction } from '../match-panel/match-panel.component';

@Component({
  selector: 'app-game-screen', standalone: true, templateUrl: './game-screen.component.html',
  imports: [BoardComponent, CapturedPiecesComponent, MatchPanelComponent], changeDetection: ChangeDetectionStrategy.Default,
})
export class GameScreenComponent {
  readonly game = input.required<Game>();
  readonly mode = input<Mode>('computer');
  readonly side = input<Side>();
  readonly redName = input.required<string>();
  readonly blackName = input.required<string>();
  readonly selected = input('');
  readonly flipped = input(false);
  readonly busy = input(false);
  readonly hint = input('');
  readonly hintThinking = input(false);
  readonly pending = input(false);
  readonly tutorialPosition = input<ReadonlyMap<string, BoardPiece>>();
  readonly tutorialSource = input('');
  readonly tutorialDestinations = input<readonly string[]>([]);
  readonly squareSelected = output<string>();
  readonly action = output<GameAction>();
}
