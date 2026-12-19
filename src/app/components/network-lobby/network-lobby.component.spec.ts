import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../../core/game';
import { type Room } from '../../core/network';
import { NetworkLobbyComponent } from './network-lobby.component';

const alice = { id: 'a', name: 'Alice' }, bob = { id: 'b', name: 'Bob' };
function room(): Room {
  return { id: 'r', title: 'Cup', kind: 'tournament', host: 'a', players: [alice, bob], started: false, matches: [] };
}
describe('NetworkLobbyComponent', () => {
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
    expect(fixture.nativeElement.querySelector('tbody tr')?.textContent).toContain('Alice');
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    buttons.find(b => b.textContent?.includes('Alice vs Bob'))!.click();
    expect(selected).toHaveBeenCalledWith('m');
  });
});
