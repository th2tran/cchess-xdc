import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Game, gameStatus, type Side } from '../../core/game';
import { type Mode } from '../../core/network';

export type GameAction = 'flip' | 'resign' | 'undo' | 'new' | 'retry' | 'hint' | 'tutorial' | 'tournament-lobby';
@Component({
  selector: 'app-match-panel', standalone: true, templateUrl: './match-panel.component.html',
  changeDetection: ChangeDetectionStrategy.Default,
})
export class MatchPanelComponent {
  readonly game = input.required<Game>();
  readonly mode = input<Mode>('computer');
  readonly side = input<Side>();
  readonly busy = input(false);
  readonly hint = input('');
  readonly hintThinking = input(false);
  readonly pending = input(false);
  readonly action = output<GameAction>();
  get status(): string { return this.hintThinking() ? 'Finding a move hint…' : gameStatus(this.game(), this.busy()); }
}
