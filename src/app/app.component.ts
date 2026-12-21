import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, inject, ViewChild, type OnDestroy, type OnInit } from '@angular/core';
import { Game, opposite, square, type Level, type Side } from './core/game';
import { isRoomComplete, Network, type Event, type Invitation, type Match, type Mode, type Player, type Room } from './core/network';
import { SoundService } from './core/sound.service';
import { MusicService } from './core/music.service';
import { DiagnosticsService, type LogLevel } from './core/diagnostics.service';
import { ComputerSetupComponent } from './components/computer-setup/computer-setup.component';
import { NetworkLobbyComponent } from './components/network-lobby/network-lobby.component';
import { GameScreenComponent } from './components/game-screen/game-screen.component';
import { TutorialComponent } from './components/tutorial/tutorial.component';
import { type GameAction } from './components/match-panel/match-panel.component';
import { version } from '../../package.json';

@Component({
  selector: 'app-root', standalone: true, templateUrl: './app.component.html',
  imports: [ComputerSetupComponent, NetworkLobbyComponent, GameScreenComponent, TutorialComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.Default,
})
export class AppComponent implements OnInit, OnDestroy {
  readonly sound = inject(SoundService);
  readonly music = inject(MusicService);
  readonly diagnostics = inject(DiagnosticsService);
  soundNotice = '';
  musicNotice = '';
  @ViewChild('lobbyDialog') private lobbyDialog?: ElementRef<HTMLDialogElement>;
  readonly version = version;
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly modes: { id: Mode; label: string }[] = [
    { id: 'computer', label: 'Versus computer' }, { id: 'duel', label: 'Network 1-on-1' },
    { id: 'tournament', label: 'Network tournament' },
  ];
  mode: Mode = 'computer';
  level: Level = 'beginner';
  human: Side = 'black';
  launched = false;
  computerSetupOpen = false;
  launchLevel: Level = 'beginner';
  launchSide: Side = 'black';
  local = new Game();
  selected = '';
  roomId = '';
  matchId = '';
  flipped = true;
  busy = false;
  hint = '';
  hintThinking = false;
  error = '';
  ready = false;
  tutorialOpen = false;
  celebratingRoomId = '';
  private openingTutorial = false;
  private pendingTutorialResignation?: { id: string; roomId: string; matchId: string };
  private completedTournamentRooms = new Set<string>();
  private celebrationTimer?: ReturnType<typeof setTimeout>;
  private readonly dismissedInvitations = new Set<string>();
  private worker?: Worker;
  private requestId = 0;
  readonly network = new Network(event => this.networkChanged(event), message => {
    this.diagnostics.log('warning', `Network: ${message}`);
    this.error = message; this.render();
  }, message => this.diagnostics.log('info', `Network: ${message}`));

  get room(): Room | undefined { return this.network.rooms.find(r => r.id === this.roomId); }
  get match(): Match | undefined { return this.room?.matches.find(m => m.id === this.matchId); }
  get game(): Game | undefined { return !this.launched ? undefined : this.mode === 'computer' ? this.local : this.match?.game; }
  get rooms(): Room[] { return this.network.rooms.filter(r => r.kind === this.mode); }
  get celebrating(): boolean {
    return this.mode === 'tournament' && !this.game && !this.tutorialOpen &&
      !!this.roomId && this.roomId === this.celebratingRoomId;
  }
  private syncCelebrationMusic(): void {
    const game = this.game;
    this.music.setMatchActive(!!game && !game.result && !this.tutorialOpen);
    this.music.setCelebrating(this.celebrating);
  }
  get incomingInvitations(): Invitation[] {
    return this.network.invitations.filter(invite => invite.to.id === this.network.player.id &&
      invite.status === 'pending' && !this.dismissedInvitations.has(this.invitationKey(invite)));
  }
  get hiddenIncomingInvitations(): Invitation[] {
    return this.network.invitations.filter(invite => invite.to.id === this.network.player.id &&
      invite.status === 'pending' && this.dismissedInvitations.has(this.invitationKey(invite)));
  }
  get outgoingInvitations(): Invitation[] {
    return this.network.invitations.filter(invite => invite.from.id === this.network.player.id &&
      invite.status !== 'accepted' && !this.dismissedInvitations.has(this.invitationKey(invite)));
  }
  private invitationKey(invitation: Invitation): string { return `${invitation.id}:${invitation.status}`; }
  dismissInvitation(invitation: Invitation): void { this.dismissedInvitations.add(this.invitationKey(invitation)); }
  showHiddenInvitations(): void {
    for (const invitation of this.hiddenIncomingInvitations) this.dismissedInvitations.delete(this.invitationKey(invitation));
  }
  get mySide(): Side | undefined {
    if (this.mode === 'computer') return this.human;
    return this.match?.red.id === this.network.player.id ? 'red' : this.match?.black.id === this.network.player.id ? 'black' : undefined;
  }
  get canPlay(): boolean {
    return this.ready && !!this.game && !this.game.result && this.game.turn === this.mySide && !this.busy && !this.network.pending;
  }
  get redName(): string { return this.mode === 'computer' ? this.human === 'red' ? 'You' : 'Wukong' : this.match?.red.name ?? ''; }
  get blackName(): string { return this.mode === 'computer' ? this.human === 'black' ? 'You' : 'Wukong' : this.match?.black.name ?? ''; }
  private render(): void { this.changeDetector.markForCheck(); }
  private networkChanged(event?: Event): void {
    const completedRooms = new Set(this.network.rooms.filter(room => room.kind === 'tournament' && isRoomComplete(room)).map(room => room.id));
    const tournamentJustCompleted = !!event && completedRooms.has(this.roomId) && !this.completedTournamentRooms.has(this.roomId);
    this.completedTournamentRooms = completedRooms;
    if (event) this.diagnostics.log('verbose', `Network event received: type=${event.type}.`);
    if (event?.type === 'invite' || event?.type === 'respond') {
      this.diagnostics.log('info', `Network invitation UI update: type=${event.type}, ready=${this.ready}, mode=${this.mode}, activeGame=${!!this.game}.`);
    }
    if (this.ready && (this.mode !== 'duel' || !this.game) && (event?.type === 'respond' || event?.type === 'invite')) {
      const room = this.network.rooms.find(candidate => candidate.id === event.room);
      const match = room?.matches[0];
      const accepted = this.network.invitations.find(invite => invite.room === event.room && invite.status === 'accepted');
      const relevant = event.type === 'respond' ? match?.head === event.id : accepted?.id === event.id;
      this.diagnostics.log('info', `Network match transition: accepted=${!!accepted}, match=${!!match}, relevant=${relevant}, participant=${!!match && (match.red.id === this.network.player.id || match.black.id === this.network.player.id)}.`);
      if (accepted && relevant && match && (match.red.id === this.network.player.id || match.black.id === this.network.player.id)) {
        if (this.mode !== 'duel') this.selectMode('duel');
        this.roomId = room!.id;
        this.chooseMatch(match.id);
      }
    }
    const match = this.match;
    const waiting = this.pendingTutorialResignation;
    if (waiting && event?.id === waiting.id) {
      this.pendingTutorialResignation = undefined;
      const resignedMatch = this.network.rooms.find(room => room.id === waiting.roomId)?.matches.find(m => m.id === waiting.matchId);
      if (resignedMatch?.head === waiting.id) {
        this.selected = '';
        this.tutorialOpen = true;
      } else {
        this.error = 'Your resignation was not accepted. The tutorial was not opened.';
      }
    } else if (waiting && !this.network.pending) {
      this.pendingTutorialResignation = undefined;
    }
    if (this.ready && this.mode !== 'computer' && event?.type === 'move' && match?.id === event.match && match.head === event.id) {
      this.playSound(match.game.lastMoveCaptured, !!match.game.checkmatedSide);
    }
    if (this.ready && this.mode === 'tournament' && tournamentJustCompleted &&
        !this.tutorialOpen && !this.openingTutorial && !this.pendingTutorialResignation) {
      if (this.game) {
        const dialog = this.lobbyDialog?.nativeElement;
        if (dialog?.open) dialog.close();
        this.chooseRoom(this.roomId);
      }
      this.celebratingRoomId = this.roomId;
      clearTimeout(this.celebrationTimer);
      this.celebrationTimer = setTimeout(() => {
        this.celebratingRoomId = '';
        this.celebrationTimer = undefined;
        this.syncCelebrationMusic();
        this.render();
      }, 30_000);
    }
    this.syncCelebrationMusic();
    this.render();
  }
  private reportSound(error: unknown): void {
    this.soundNotice = `Sound unavailable: ${error instanceof Error ? error.message : String(error)}`;
    this.diagnostics.log('error', this.soundNotice);
    this.render();
  }
  private unlockSound(): void {
    void this.sound.unlock().catch(error => this.reportSound(error));
  }
  @HostListener('document:pointerdown')
  @HostListener('document:keydown')
  unlockMusic(): void {
    void this.music.unlock().then(() => {
      if (this.music.enabled() && this.musicNotice) { this.musicNotice = ''; this.render(); }
    }).catch(error => {
      if (this.music.enabled()) {
        this.musicNotice = `Music unavailable: ${error instanceof Error ? error.message : String(error)}`;
        this.diagnostics.log('error', this.musicNotice);
        this.render();
      }
    });
  }
  private playSound(capture: boolean, checkmate: boolean): void {
    void this.sound.play(capture, checkmate).catch(error => this.reportSound(error));
  }
  toggleSound(): void {
    this.attempt(() => { this.sound.toggle(); this.soundNotice = ''; });
    if (this.sound.enabled()) this.unlockSound();
  }
  toggleMusic(): void {
    this.attempt(() => { this.music.toggle(); this.musicNotice = ''; });
    if (this.music.enabled()) this.unlockMusic();
  }
  setSoundVolume(volume: number): void { this.attempt(() => this.sound.setVolume(volume)); }
  setMusicVolume(volume: number): void { this.attempt(() => this.music.setVolume(volume)); }
  setLogLevel(level: LogLevel, input: HTMLInputElement): void {
    this.attempt(() => this.diagnostics.setEnabled(level, input.checked));
    input.checked = this.diagnostics.enabled().includes(level);
  }
  private playSoloMove(move: string): void {
    if (!this.local.play(move)) throw new Error('Cannot play this move.');
    this.diagnostics.log('verbose', `Computer game move played: capture=${this.local.lastMoveCaptured}.`);
    this.hint = '';
    this.playSound(this.local.lastMoveCaptured, !!this.local.checkmatedSide);
    this.syncCelebrationMusic();
    this.persist();
  }
  private persist(): void {
    localStorage.setItem('xiangqi-solo', JSON.stringify({ moves: this.local.moves, result: this.local.result, human: this.human, level: this.level }));
  }
  private attempt(action: () => void): void {
    try { this.error = ''; action(); }
    catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
      this.diagnostics.log('error', `Action failed: ${this.error}`);
    }
    this.render();
  }
  private stopEngine(): void {
    this.worker?.terminate(); this.worker = undefined; this.busy = false; this.requestId++;
    this.hint = ''; this.hintThinking = false;
  }
  think(): void {
    if (!this.launched || !this.ready || this.mode !== 'computer' || this.local.result || this.local.turn === this.human || this.busy) return;
    this.search('move');
  }
  requestHint(): void {
    if (this.mode !== 'computer' || !this.canPlay) return;
    this.selected = '';
    this.search('hint');
  }
  private search(purpose: 'move' | 'hint'): void {
    this.attempt(() => {
      this.diagnostics.log('info', `Engine search started: purpose=${purpose}, level=${purpose === 'hint' ? 'advanced' : this.level}.`);
      this.busy = true;
      this.hint = '';
      this.hintThinking = purpose === 'hint';
      const id = ++this.requestId;
      this.worker = new Worker(new URL('./core/engine.worker', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<{ id: number; move?: string; error?: string }>) => {
        if (data.id !== this.requestId) return;
        this.diagnostics.log('info', `Engine search completed: purpose=${purpose}, error=${!!data.error}.`);
        this.stopEngine();
        this.attempt(() => {
          if (data.error) throw new Error(`Engine error: ${data.error}`);
          if (!data.move || !this.local.legal.includes(data.move)) throw new Error('Engine returned an invalid move.');
          if (purpose === 'hint') {
            this.hint = data.move;
            this.selected = data.move.slice(0, 2);
          } else {
            this.playSoloMove(data.move);
          }
        });
      };
      this.worker.onerror = event => {
        if (id !== this.requestId) return;
        this.diagnostics.log('error', `Engine worker failed: ${event.message || 'worker could not load'}`);
        this.stopEngine(); this.error = `Engine failed: ${event.message || 'worker could not load'}`; this.render();
      };
      this.worker.postMessage({ id, moves: this.local.moves, level: purpose === 'hint' ? 'advanced' : this.level, purpose });
    });
    if (this.error) this.stopEngine();
  }
  selectMode(mode: Mode): void {
    this.diagnostics.log('info', `Game mode selected: ${mode}.`);
    this.unlockSound();
    this.tutorialOpen = false; this.pendingTutorialResignation = undefined;
    this.stopEngine(); this.launched = true; this.mode = mode; this.selected = ''; this.roomId = ''; this.matchId = '';
    this.syncCelebrationMusic();
    if (mode === 'tournament' && this.ready) this.attempt(() => this.network.discoverTournaments());
    this.render(); this.think();
  }
  startComputer(): void {
    if (!this.ready) return;
    this.attempt(() => {
      if (this.launchSide !== this.human) this.local = new Game();
      this.human = this.launchSide;
      this.level = this.launchLevel;
      this.flipped = this.human === 'black';
      this.persist();
    });
    if (!this.error) this.selectMode('computer');
  }
  setLevel(value: Level): void {
    this.unlockSound();
    this.attempt(() => { this.level = value; this.stopEngine(); this.persist(); });
    this.think();
  }
  setSide(value: Side): void {
    this.unlockSound();
    if (this.local.moves.length && !window.confirm('Changing sides starts a new game. Continue?')) { this.render(); return; }
    this.human = value; this.newGame();
  }
  newGame(): void {
    this.attempt(() => {
      this.diagnostics.log('info', 'New computer game started.');
      this.stopEngine(); this.local = new Game(); this.selected = ''; this.flipped = this.human === 'black'; this.persist();
    });
    this.syncCelebrationMusic();
    this.think();
  }
  play(coord: string): void {
    if (!this.canPlay || !this.game) return;
    this.unlockSound();
    this.attempt(() => {
      const game = this.game!;
      const move = this.selected + coord;
      if (this.selected && game.legal.includes(move)) {
        if (this.mode === 'computer') this.playSoloMove(move);
        else this.network.send({ type: 'move', room: this.roomId, match: this.matchId, parent: this.match!.head, move });
        this.selected = '';
      } else {
        const piece = game.engine.getPiece(square('abcdefghi'.indexOf(coord[0]), 9 - Number(coord[1])));
        this.selected = piece && (piece <= 7 ? 'red' : 'black') === game.turn && coord !== this.selected ? coord : '';
      }
    });
    if (!this.error) this.think();
  }
  undo(): void {
    if (this.busy || !this.local.moves.length) return;
    this.attempt(() => {
      this.stopEngine();
      const moves = this.local.moves.slice(0, -1);
      if (moves.length % 2 === (this.human === 'red' ? 1 : 0) && moves.length) moves.pop();
      this.local = new Game();
      for (const move of moves) this.local.play(move);
      this.selected = ''; this.persist();
    });
    this.syncCelebrationMusic();
    this.think();
  }
  resign(): void {
    if (!this.game || this.game.result || !this.mySide || !window.confirm('Resign this game?')) return;
    this.attempt(() => {
      if (this.mode === 'computer') { this.stopEngine(); this.local.result = opposite(this.human); this.persist(); }
      else this.network.send({ type: 'resign', room: this.roomId, match: this.matchId, parent: this.match!.head });
    });
    this.syncCelebrationMusic();
  }
  chooseRoom(id: string): void {
    this.pendingTutorialResignation = undefined; this.roomId = id; this.matchId = ''; this.selected = '';
    this.syncCelebrationMusic();
  }
  chooseMatch(id: string): void {
    this.unlockSound();
    this.pendingTutorialResignation = undefined;
    this.lobbyDialog?.nativeElement.close();
    this.matchId = id; this.selected = ''; this.flipped = this.mySide !== 'red';
    this.syncCelebrationMusic();
  }
  createRoom(title: string): void {
    this.diagnostics.log('info', `Tournament creation requested: mode=${this.mode}, ready=${this.ready}, pending=${!!this.network.pending}, titleLength=${title.trim().length}.`);
    this.attempt(() => {
      if (this.mode !== 'tournament') throw new Error('Invite an available peer to start a 1-on-1 match.');
      if (!title.trim()) throw new Error('Enter a room name.');
      const id = crypto.randomUUID();
      this.network.send({ type: 'create', room: id, kind: 'tournament', title: title.trim() });
      this.roomId = id; this.matchId = '';
      this.syncCelebrationMusic();
      this.diagnostics.log('info', 'Tournament create action dispatched; room selected.');
    });
  }
  invitePeer(peer: Player): void {
    this.diagnostics.log('info', 'Network 1-on-1 invitation requested.');
    this.attempt(() => this.network.send({ type: 'invite', room: crypto.randomUUID(), target: peer.id, targetName: peer.name }));
  }
  openPeerMenu(event: MouseEvent, menu: HTMLDetailsElement): void { event.preventDefault(); menu.open = true; }
  respondToInvite(response: { invitation: Invitation; accept: boolean }): void {
    this.unlockSound();
    this.diagnostics.log('info', `Network 1-on-1 invitation response requested: accept=${response.accept}.`);
    this.attempt(() => this.network.send({ type: 'respond', room: response.invitation.room,
      invite: response.invitation.id, accept: response.accept }));
  }
  joinRoom(): void { this.attempt(() => this.network.send({ type: 'join', room: this.roomId })); }
  startRoom(): void { this.attempt(() => this.network.send({ type: 'start', room: this.roomId })); }
  gameAction(action: GameAction): void {
    this.unlockSound();
    switch (action) {
      case 'flip': this.flipped = !this.flipped; break;
      case 'new': this.newGame(); break;
      case 'undo': this.undo(); break;
      case 'resign': this.resign(); break;
      case 'retry': this.think(); break;
      case 'hint': this.requestHint(); break;
      case 'tutorial': this.openTutorial(); break;
      case 'tournament-lobby': if (this.mode === 'tournament') this.chooseRoom(this.roomId); break;
    }
  }
  openTutorial(): void {
    const game = this.game, side = this.mySide;
    if (!game || game.result || !side) {
      this.tutorialOpen = true;
      this.syncCelebrationMusic();
      return;
    }
    if (this.mode !== 'computer' && this.network.pending) {
      this.error = 'Wait for the previous chat update to be confirmed before opening the tutorial.';
      return;
    }
    const message = this.mode === 'computer'
      ? 'Abort the current game and open the tutorial?'
      : 'Resign the current match and open the tutorial? Your opponent will win.';
    if (!window.confirm(message)) return;
    this.attempt(() => {
      if (this.mode === 'computer') {
        this.stopEngine();
        this.local.result = opposite(side);
        try { this.persist(); }
        catch (error) { this.local.result = null; this.think(); throw error; }
        this.selected = '';
        this.tutorialOpen = true;
      } else {
        const match = this.match;
        if (!match) throw new Error('The match is no longer available.');
        const roomId = this.roomId, matchId = this.matchId;
        this.openingTutorial = true;
        let id: string;
        try { id = this.network.send({ type: 'resign', room: roomId, match: matchId, parent: match.head }); }
        finally { this.openingTutorial = false; }
        const updated = this.network.rooms.find(room => room.id === roomId)?.matches.find(m => m.id === matchId);
        if (updated?.head === id) {
          this.selected = '';
          this.tutorialOpen = true;
        } else if (this.network.pending === id) {
          this.pendingTutorialResignation = { id, roomId, matchId };
        } else {
          throw new Error('Your resignation was not accepted. The tutorial was not opened.');
        }
      }
    });
    this.syncCelebrationMusic();
  }

  closeTutorial(): void { this.tutorialOpen = false; this.syncCelebrationMusic(); }

  async ngOnInit(): Promise<void> {
    try { this.diagnostics.initialize(); }
    catch (error) {
      this.error = `Diagnostic settings unavailable: ${error instanceof Error ? error.message : String(error)}`;
      this.diagnostics.log('error', this.error);
    }
    this.diagnostics.log('info', `App started: version=${version}, host=${this.network.demo ? 'browser' : 'webxdc'}.`);
    try { this.sound.initialize(); }
    catch (error) { this.reportSound(error); }
    try { this.music.initialize(); }
    catch (error) {
      this.musicNotice = `Music unavailable: ${error instanceof Error ? error.message : String(error)}`;
      this.diagnostics.log('error', this.musicNotice);
      this.render();
    }
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('xiangqi-solo') ?? 'null');
      if (saved !== null) {
        if (typeof saved !== 'object') throw new Error('Invalid saved game');
        const s = saved as Record<string, unknown>;
        if (!Array.isArray(s.moves) || !s.moves.every(m => typeof m === 'string') ||
            (s.human !== 'red' && s.human !== 'black') ||
            (s.level !== 'beginner' && s.level !== 'intermediate' && s.level !== 'advanced') ||
            (s.result !== null && s.result !== 'red' && s.result !== 'black' && s.result !== 'draw')) throw new Error('Invalid saved game');
        const restored = new Game();
        for (const move of s.moves) if (!restored.play(move)) throw new Error('Saved game contains an illegal move');
        this.local = restored; this.human = s.human; this.level = s.level;
        if (s.result && !this.local.result) this.local.result = s.result;
        this.flipped = this.human === 'black';
      }
    } catch (e) {
      this.error = `Could not restore your game: ${e instanceof Error ? e.message : String(e)}. Use New game to reset it.`;
      this.diagnostics.log('error', this.error);
    }
    try {
      await this.network.init();
      this.diagnostics.log('info', 'Network initialized.');
    }
    catch (e) {
      this.error = `Network unavailable: ${e instanceof Error ? e.message : String(e)}`;
      this.diagnostics.log('error', this.error);
    }
    this.diagnostics.log('info', 'App initialization complete.');
    this.launchLevel = this.level; this.launchSide = this.human;
    this.ready = true; this.render();
    if (this.mode === 'tournament' && !this.error) this.attempt(() => this.network.discoverTournaments());
    if (!this.error) this.think();
  }
  ngOnDestroy(): void {
    clearTimeout(this.celebrationTimer); this.music.setCelebrating(false, false); this.stopEngine(); this.network.destroy();
  }
}
