import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { gameStatus } from '../../core/game';
import { standings, type Match, type Player, type Room } from '../../core/network';

@Component({
  selector: 'app-network-lobby', standalone: true, templateUrl: './network-lobby.component.html',
  changeDetection: ChangeDetectionStrategy.Default,
})
export class NetworkLobbyComponent {
  readonly mode = input.required<'duel' | 'tournament'>();
  readonly rooms = input.required<Room[]>();
  readonly room = input<Room>();
  readonly matchId = input('');
  readonly player = input.required<Player>();
  readonly pending = input(false);
  readonly demo = input(false);
  readonly create = output<string>();
  readonly selectRoom = output<string>();
  readonly selectMatch = output<string>();
  readonly join = output<void>();
  readonly start = output<void>();
  readonly status = gameStatus;
  get scores() { return this.room() ? standings(this.room()!) : []; }
  get complete(): boolean { return !!this.room()?.matches.length && this.room()!.matches.every(m => m.game.result); }
  get joined(): boolean { return !!this.room()?.players.some(p => p.id === this.player().id); }
  get full(): boolean { return !!this.room() && this.room()!.players.length >= (this.mode() === 'duel' ? 2 : 8); }
  isParticipant(match: Match): boolean { return match.red.id === this.player().id || match.black.id === this.player().id; }
}
