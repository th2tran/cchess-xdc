import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { DiagnosticsService } from '../../core/diagnostics.service';
import { gameStatus } from '../../core/game';
import { isRoomComplete, standings, type Match, type Player, type Room } from '../../core/network';

@Component({
  selector: 'app-network-lobby', standalone: true, templateUrl: './network-lobby.component.html',
  changeDetection: ChangeDetectionStrategy.Default,
})
export class NetworkLobbyComponent {
  private readonly diagnostics = inject(DiagnosticsService);
  readonly mode = input.required<'duel' | 'tournament'>();
  readonly rooms = input.required<Room[]>();
  readonly room = input<Room>();
  readonly matchId = input('');
  readonly player = input.required<Player>();
  readonly pending = input(false);
  readonly demo = input(false);
  readonly celebrating = input(false);
  readonly create = output<string>();
  readonly selectRoom = output<string>();
  readonly selectMatch = output<string>();
  readonly join = output<void>();
  readonly start = output<void>();
  readonly status = gameStatus;
  readonly isComplete = isRoomComplete;
  get listedRooms(): Room[] {
    return this.mode() === 'tournament'
      ? [...this.rooms()].sort((a, b) => Number(a.started || a.players.length >= 8) - Number(b.started || b.players.length >= 8))
      : this.rooms();
  }
  logInvalidTitle(title: HTMLInputElement): void {
    this.diagnostics.log('warning', `Tournament room name validation failed: titleLength=${title.value.trim().length}, valueMissing=${title.validity.valueMissing}, tooLong=${title.validity.tooLong}.`);
  }
  createTournament(title: HTMLInputElement, source: 'button' | 'keyboard'): void {
    this.diagnostics.log('info', `Tournament create ${source}: titleLength=${title.value.trim().length}, valid=${title.validity.valid}, pending=${this.pending()}.`);
    if (this.pending() || !title.reportValidity()) return;
    this.create.emit(title.value);
  }
  createTournamentOnEnter(event: Event, title: HTMLInputElement): void {
    if (!(event instanceof KeyboardEvent) || event.isComposing) return;
    event.preventDefault();
    this.createTournament(title, 'keyboard');
  }
  get scores() {
    const room = this.room();
    const scores = room ? standings(room) : [];
    let rank = 0;
    return scores.map((score, index) => {
      if (index === 0 || score.points !== scores[index - 1].points) rank = index + 1;
      return { ...score, rank };
    });
  }
  get winners() { return this.scores.filter(score => score.rank === 1); }
  get winnerNames(): string { return this.winners.map(score => score.player.name).join(', '); }
  get complete(): boolean { return isRoomComplete(this.room()); }
  get joined(): boolean { return !!this.room()?.players.some(p => p.id === this.player().id); }
  get full(): boolean { return !!this.room() && this.room()!.players.length >= (this.mode() === 'duel' ? 2 : 8); }
  isParticipant(match: Match): boolean { return match.red.id === this.player().id || match.black.id === this.player().id; }
  isWaitingForMyMove(match: Match): boolean {
    return !match.game.result && match.game.moves.length > 0 && match[match.game.turn].id === this.player().id;
  }
}
