import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { TutorialComponent } from './tutorial.component';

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
});
