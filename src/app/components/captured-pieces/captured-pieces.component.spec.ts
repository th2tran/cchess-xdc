import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { CapturedPiecesComponent } from './captured-pieces.component';

describe('CapturedPiecesComponent', () => {
  it('renders all 16 captured pieces, including duplicates, without board controls', async () => {
    const fixture = TestBed.createComponent(CapturedPiecesComponent);
    fixture.componentRef.setInput('side', 'black');
    fixture.componentRef.setInput('pieces', [1, 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7]);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('[role="img"]')).toHaveLength(16);
    expect(root.querySelectorAll('[aria-label="red Pawn"]')).toHaveLength(5);
    expect(root.querySelectorAll('svg.red')).toHaveLength(16);
    expect(root.querySelector('[aria-label="red General"] text')?.textContent).toBe('帥');
    expect(root.querySelectorAll('button')).toHaveLength(0);
  });
});
