import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../../core/game';
import { DiagnosticsService } from '../../core/diagnostics.service';
import { type Room } from '../../core/network';
import { NetworkLobbyComponent } from './network-lobby.component';

const alice = { id: 'a', name: 'Alice' }, bob = { id: 'b', name: 'Bob' };
function room(): Room {
  return { id: 'r', title: 'Cup', kind: 'tournament', host: 'a', players: [alice, bob], started: false, matches: [] };
}
describe('NetworkLobbyComponent', () => {
  it('lists joinable tournaments ahead of started or full rooms', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent);
    const started = { ...room(), id: 'started', title: 'Started Cup', started: true };
    const full = { ...room(), id: 'full', title: 'Full Cup', players: Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, name: `Player ${i}` })) };
    const open = { ...room(), id: 'open', title: 'Open Cup' };
    fixture.componentRef.setInput('mode', 'tournament');
    fixture.componentRef.setInput('rooms', [started, full, open]);
    fixture.componentRef.setInput('player', bob);
    await fixture.whenStable();
    const buttons = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.room-list button'));
    expect(buttons.map(button => button.querySelector('strong')?.textContent)).toEqual(['Open Cup', 'Started Cup', 'Full Cup']);
    expect(buttons.map(button => button.querySelector('span')?.textContent)).toEqual([
      '2 players · Open to join', '2 players · In progress', '8 players · Lobby full',
    ]);
  });
  it('creates via button or Enter, validates input and respects pending updates', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent);
    fixture.componentRef.setInput('mode', 'tournament');
    fixture.componentRef.setInput('rooms', []);
    fixture.componentRef.setInput('player', alice);
    const log = vi.spyOn(TestBed.inject(DiagnosticsService), 'log');
    const create = vi.fn(); fixture.componentInstance.create.subscribe(create);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const title = root.querySelector('input')!;
    const button = root.querySelector<HTMLButtonElement>('form button')!;
    button.click();
    expect(log).toHaveBeenCalledWith('info', 'Tournament create button: titleLength=0, valid=false, pending=false.');
    expect(log).toHaveBeenCalledWith('warning', 'Tournament room name validation failed: titleLength=0, valueMissing=true, tooLong=false.');
    expect(create).not.toHaveBeenCalled();
    title.value = 'Private Cup';
    button.click();
    expect(log).toHaveBeenCalledWith('info', 'Tournament create button: titleLength=11, valid=true, pending=false.');
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenLastCalledWith('Private Cup');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    title.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(log).toHaveBeenCalledWith('info', 'Tournament create keyboard: titleLength=11, valid=true, pending=false.');
    expect(create).toHaveBeenCalledTimes(2);
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
    expect(create).toHaveBeenCalledTimes(2);
    fixture.componentRef.setInput('pending', true);
    await fixture.whenStable();
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(create).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.every(([, message]) => !message.includes('Private Cup'))).toBe(true);
  });
  it('directs 1-on-1 players to the common peer panel', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent);
    fixture.componentRef.setInput('mode', 'duel');
    fixture.componentRef.setInput('rooms', []);
    fixture.componentRef.setInput('player', alice);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).not.toContain('Create match');
    expect(root.textContent).toContain('connected peer from the panel above');
    expect(root.textContent).not.toContain('Make myself available');
  });
  it('restricts starting to the host and disables pending actions', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent), r = room();
    fixture.componentRef.setInput('mode', 'tournament');
    fixture.componentRef.setInput('rooms', [r]);
    fixture.componentRef.setInput('room', r);
    fixture.componentRef.setInput('player', bob);
    await fixture.whenStable();
    const start = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Start')!;
    expect(start().disabled).toBe(true);
    fixture.componentRef.setInput('player', alice);
    await fixture.whenStable();
    expect(start().disabled).toBe(false);
    const emitted = vi.fn(); fixture.componentInstance.start.subscribe(emitted);
    start().click(); expect(emitted).toHaveBeenCalled();
    fixture.componentRef.setInput('pending', true);
    await fixture.whenStable();
    expect(start().disabled).toBe(true);
  });
  it('highlights only unfinished matches awaiting the player after an opponent move', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent), r = room();
    const carol = { id: 'c', name: 'Carol' };
    const opponentMove = new Game(), ownMove = new Game(), spectatorMove = new Game();
    r.started = true; r.players.push(carol);
    r.matches = [
      { id: 'opponent', red: alice, black: bob, game: opponentMove, head: 's' },
      { id: 'own', red: bob, black: carol, game: ownMove, head: 's' },
      { id: 'spectator', red: alice, black: carol, game: spectatorMove, head: 's' },
    ];
    fixture.componentRef.setInput('mode', 'tournament');
    fixture.componentRef.setInput('rooms', [r]);
    fixture.componentRef.setInput('room', r);
    fixture.componentRef.setInput('player', bob);
    await fixture.whenStable();
    const matchButtons = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.panel:last-child .room-list button'));
    expect(matchButtons().every(button => !button.classList.contains('turn-needed'))).toBe(true);
    expect(opponentMove.play('a3a4')).toBe(true);
    expect(ownMove.play('a3a4')).toBe(true);
    expect(spectatorMove.play('a3a4')).toBe(true);
    fixture.componentRef.setInput('room', { ...r });
    await fixture.whenStable();
    expect(matchButtons().map(button => button.classList.contains('turn-needed'))).toEqual([true, false, false]);
    expect(matchButtons()[0].textContent).toContain('Your turn — opponent moved');
    expect(opponentMove.play('a6a5')).toBe(true);
    fixture.componentRef.setInput('room', { ...r });
    await fixture.whenStable();
    expect(matchButtons().every(button => !button.classList.contains('turn-needed'))).toBe(true);
    opponentMove.result = 'red';
    fixture.componentRef.setInput('room', { ...r });
    fixture.componentRef.setInput('player', alice);
    await fixture.whenStable();
    expect(matchButtons()[0].classList.contains('turn-needed')).toBe(false);
  });
  it('renders final scores and emits match selection without networking dependencies', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent), r = room();
    const game = new Game(); game.result = 'red';
    r.started = true; r.matches = [{ id: 'm', red: alice, black: bob, game, head: 's' }];
    fixture.componentRef.setInput('mode', 'tournament');
    fixture.componentRef.setInput('rooms', [r]);
    fixture.componentRef.setInput('room', r);
    fixture.componentRef.setInput('player', alice);
    const selected = vi.fn(); fixture.componentInstance.selectMatch.subscribe(selected);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Final standings');
    expect(fixture.nativeElement.querySelector('.room-list button')?.textContent).toContain('Complete');
    expect(fixture.nativeElement.querySelector('[role="status"]')?.textContent).toContain('Tournament winner: Alice');
    expect(fixture.nativeElement.querySelector('tbody tr')?.textContent).toContain('Alice');
    const rows: HTMLTableRowElement[] = Array.from(fixture.nativeElement.querySelectorAll('tbody tr'));
    expect(rows.map(row => row.cells[0].textContent?.trim())).toEqual(['1', '2']);
    expect(rows[0].querySelector('[aria-label="Tournament winner trophy"]')).not.toBeNull();
    expect(rows[1].querySelector('.tournament-trophy')).toBeNull();
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    buttons.find(b => b.textContent?.includes('Alice vs Bob'))!.click();
    expect(selected).toHaveBeenCalledWith('m');
  });
  it('announces joint winners and shared ranks only after the last match finishes', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent), r = room();
    const carol = { id: 'c', name: 'Carol' };
    const draw = new Game(), aliceWin = new Game(), bobWin = new Game();
    draw.result = 'draw'; aliceWin.result = 'red';
    r.started = true; r.players.push(carol);
    r.matches = [
      { id: 'ab', red: alice, black: bob, game: draw, head: 's' },
      { id: 'ac', red: alice, black: carol, game: aliceWin, head: 's' },
      { id: 'bc', red: bob, black: carol, game: bobWin, head: 's' },
    ];
    fixture.componentRef.setInput('mode', 'tournament');
    fixture.componentRef.setInput('rooms', [r]);
    fixture.componentRef.setInput('room', r);
    fixture.componentRef.setInput('player', alice);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[role="status"]')).toBeNull();
    expect(root.querySelector('.tournament-trophy')).toBeNull();
    expect(root.textContent).not.toContain('Final standings');
    expect(Array.from(root.querySelectorAll('th')).map(th => th.textContent)).not.toContain('Rank');

    bobWin.result = 'red';
    fixture.componentRef.setInput('room', { ...r });
    await fixture.whenStable();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Joint tournament winners: Alice, Bob');
    const rows = Array.from(root.querySelectorAll<HTMLTableRowElement>('tbody tr'));
    expect(rows.map(row => row.cells[0].textContent?.trim())).toEqual(['1', '1', '3']);
    expect(rows.map(row => !!row.querySelector('.tournament-trophy'))).toEqual([true, true, false]);
    expect(rows.map(row => row.cells[3].textContent?.trim())).toEqual(['1.5', '1.5', '0']);
  });
  it('keeps completed duels free of tournament announcements, ranks and trophies', async () => {
    const fixture = TestBed.createComponent(NetworkLobbyComponent), r = room();
    const game = new Game(); game.result = 'red';
    r.kind = 'duel'; r.started = true;
    r.matches = [{ id: 'm', red: alice, black: bob, game, head: 's' }];
    fixture.componentRef.setInput('mode', 'duel');
    fixture.componentRef.setInput('rooms', [r]);
    fixture.componentRef.setInput('room', r);
    fixture.componentRef.setInput('player', alice);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Final standings');
    expect(root.querySelector('[role="status"]')).toBeNull();
    expect(root.querySelector('.tournament-trophy')).toBeNull();
    expect(Array.from(root.querySelectorAll('th')).map(th => th.textContent)).toEqual(['Player', 'Played', 'Points']);
  });
});
