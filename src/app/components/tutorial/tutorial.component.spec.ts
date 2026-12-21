import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../../core/game';
import { TutorialComponent } from './tutorial.component';

function positionFen(pieces: { coord: string; glyph: string; color: 'red' | 'black' }[]): string {
  const types: Record<string, string> = {
    '兵': 'P', '卒': 'P', '仕': 'A', '士': 'A', '相': 'B', '象': 'B',
    '馬': 'N', '炮': 'C', '砲': 'C', '車': 'R', '帥': 'K', '將': 'K',
  };
  const position = new Map(pieces.map(piece => [
    piece.coord, piece.color === 'red' ? types[piece.glyph] : types[piece.glyph].toLowerCase(),
  ]));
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

describe('TutorialComponent', () => {
  it('navigates through the lessons and closes at the end', async () => {
    const fixture = TestBed.createComponent(TutorialComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Welcome to Xiangqi');
    const close = vi.fn();
    fixture.componentInstance.close.subscribe(close);

    fixture.componentInstance.next();
    fixture.componentInstance.index = 2;
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.step.title).toBe('Move a Chariot');
    fixture.componentInstance.index = fixture.componentInstance.steps.length - 1;
    await fixture.whenStable();
    fixture.componentInstance.finish();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('requires a source and destination before completing practice', async () => {
    const fixture = TestBed.createComponent(TutorialComponent);
    fixture.componentInstance.index = 2;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.selectSquare('e5');
    expect(fixture.componentInstance.practiceComplete).toBe(false);
    fixture.componentInstance.selectSquare('e1');
    fixture.componentInstance.selectSquare('e5');
    expect(fixture.componentInstance.practiceComplete).toBe(true);
  });

  it('uses legal moves for all movement lessons', () => {
    const component = TestBed.createComponent(TutorialComponent).componentInstance;
    const lessons = component.steps.filter(step => step.practice && !step.challenge);
    expect(lessons.length).toBeGreaterThanOrEqual(8);
    for (const step of lessons) {
      const game = new Game(positionFen(step.pieces));
      for (const destination of step.destinations ?? []) {
        expect(game.legal, step.title).toContain(`${step.source}${destination}`);
      }
    }
  });

  it('shows all legal moves only after selecting the practice piece', async () => {
    const fixture = TestBed.createComponent(TutorialComponent);
    const component = fixture.componentInstance;
    component.index = component.steps.findIndex(step => step.title === 'Use the Horse carefully');
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const square = (coord: string) => element.querySelector<HTMLButtonElement>(`[data-square="${coord}"]`)!;
    expect(square('e1').getAttribute('aria-pressed')).toBe('false');
    expect(element.querySelectorAll('.cell.legal')).toHaveLength(0);
    square('e1').click();
    fixture.detectChanges();
    expect(square('e1').getAttribute('aria-pressed')).toBe('true');
    expect(square('g2').classList.contains('legal')).toBe(true);
    expect(square('c2').classList.contains('legal')).toBe(true);
    expect(square('d3').classList.contains('legal')).toBe(false);
    expect(square('f3').classList.contains('legal')).toBe(false);
    square('c2').click();
    fixture.detectChanges();
    expect(component.practiceComplete).toBe(false);
    expect(element.textContent).toContain('Try the destination named in the lesson');
    square('g2').click();
    fixture.detectChanges();
    expect(component.practiceComplete).toBe(true);
    expect(element.querySelectorAll('.cell.legal')).toHaveLength(0);
  });

  it('highlights exactly the legal moves for every practice and challenge piece', () => {
    const component = TestBed.createComponent(TutorialComponent).componentInstance;
    for (const [index, step] of component.steps.entries()) {
      if (!step.practice) continue;
      component.index = index;
      const game = new Game(positionFen(step.pieces));
      for (const piece of step.pieces.filter(piece =>
        piece.color === 'red' && (step.challenge || piece.coord === step.source))) {
        component.selectSquare(piece.coord);
        const legal = game.legal.filter(move => move.startsWith(piece.coord)).map(move => move.slice(2));
        expect(component.destinations, `${step.title}: ${piece.coord}`).toEqual(legal);
      }
    }
  });

  it('gives challenge feedback and resets selection and hints on navigation', () => {
    const component = TestBed.createComponent(TutorialComponent).componentInstance;
    component.index = component.steps.findIndex(step => !!step.challenge);
    expect(component.selected).toBe('');
    expect(component.hint).toBe('');
    expect(component.destinations).toEqual([]);
    component.selectSquare('e3');
    expect(component.feedback).toContain('Select a red piece');
    component.selectSquare('e0');
    component.selectSquare('d0');
    expect(component.practiceComplete).toBe(false);
    expect(component.feedback).toContain('Try again');
    component.next();
    expect(component.step.label).toBe('CHALLENGE 1 OF 4');
    component.hintVisible = true;
    expect(component.hint).toBe('a3e3');
    component.selectSquare('a3');
    component.selectSquare('e3');
    expect(component.practiceComplete).toBe(true);
    expect(component.pieceMap.get('e3')?.color).toBe('red');
    expect(component.pieceMap.has('a3')).toBe(false);
    component.next();
    component.previous();
    expect(component.practiceComplete).toBe(false);
    expect(component.hintVisible).toBe(false);
    expect(component.feedback).toBe('');
    expect(component.selected).toBe('');
    expect(component.destinations).toEqual([]);
    expect(component.pieceMap.get('e3')?.color).toBe('black');
  });

  it('lets players request a hint and solve a challenge on the board', async () => {
    const fixture = TestBed.createComponent(TutorialComponent);
    fixture.componentInstance.index = fixture.componentInstance.steps.findIndex(step => !!step.challenge);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const source = element.querySelector<HTMLButtonElement>('[data-square="a3"]')!;
    const target = element.querySelector<HTMLButtonElement>('[data-square="e3"]')!;
    expect(source.getAttribute('aria-pressed')).toBe('false');
    expect(target.classList.contains('legal')).toBe(false);
    element.querySelector<HTMLButtonElement>('.tutorial-hint')!.click();
    fixture.detectChanges();
    expect(source.getAttribute('aria-pressed')).toBe('false');
    expect(source.classList.contains('hint')).toBe(true);
    expect(target.classList.contains('hint')).toBe(true);
    expect(target.classList.contains('legal')).toBe(false);
    source.click();
    fixture.detectChanges();
    expect(source.getAttribute('aria-pressed')).toBe('true');
    expect(target.classList.contains('legal')).toBe(true);
    target.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('removing the check and winning material');
    expect(element.querySelector<HTMLButtonElement>('.tutorial-actions .primary')?.disabled).toBe(false);
  });

  it('offers four legal tactical solutions, including a unique mate in one', () => {
    const component = TestBed.createComponent(TutorialComponent).componentInstance;
    const challenges = component.steps.filter(step => !!step.challenge);
    expect(challenges).toHaveLength(4);
    for (const [index, step] of challenges.entries()) {
      const game = new Game(positionFen(step.pieces));
      expect(game.turn, step.title).toBe('red');
      expect(game.engine.inCheck(1), step.title).toBeFalsy();
      expect(game.check, step.title).toBe(index === 0);
      const solution = `${step.source}${step.destinations?.[0]}`;
      expect(game.legal, step.title).toContain(solution);
      if (index === 3) {
        const mates = game.legal.filter(move => {
          const candidate = new Game(positionFen(step.pieces));
          candidate.play(move);
          return candidate.checkmatedSide === 'black';
        });
        expect(mates).toEqual([solution]);
      }
      expect(game.play(solution)).toBe(true);
      expect(game.check, step.title).toBe(index === 3);
      if (index < 3) expect(game.captured.red).toContain(13);
    }
  });
});
