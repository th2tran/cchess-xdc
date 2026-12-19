import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../../core/game';
import { GameScreenComponent } from './game-screen.component';

describe('GameScreenComponent', () => {
  it('composes player bars, board and panel and forwards child events', async () => {
    const fixture = TestBed.createComponent(GameScreenComponent);
    fixture.componentRef.setInput('game', new Game());
    fixture.componentRef.setInput('redName', 'Alice');
    fixture.componentRef.setInput('blackName', 'Wukong');
    const square = vi.fn(), action = vi.fn();
    fixture.componentInstance.squareSelected.subscribe(square);
    fixture.componentInstance.action.subscribe(action);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.player-bar')).toHaveLength(2);
    root.querySelector<HTMLButtonElement>('[data-square="a3"]')!.click();
    expect(square).toHaveBeenCalledWith('a3');
    Array.from(root.querySelectorAll('button')).find(b => b.textContent?.includes('Flip board'))!.click();
    expect(action).toHaveBeenCalledWith('flip');
  });
});
