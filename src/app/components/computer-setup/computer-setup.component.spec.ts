import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ComputerSetupComponent } from './computer-setup.component';

describe('ComputerSetupComponent', () => {
  it('emits typed difficulty and side choices independently', async () => {
    const fixture = TestBed.createComponent(ComputerSetupComponent);
    const level = vi.fn(), side = vi.fn();
    fixture.componentInstance.levelChanged.subscribe(level);
    fixture.componentInstance.sideChanged.subscribe(side);
    await fixture.whenStable();
    const selects: NodeListOf<HTMLSelectElement> = fixture.nativeElement.querySelectorAll('select');
    selects[0].value = 'advanced'; selects[0].dispatchEvent(new Event('change'));
    selects[1].value = 'black'; selects[1].dispatchEvent(new Event('change'));
    expect(level).toHaveBeenCalledWith('advanced');
    expect(side).toHaveBeenCalledWith('black');
    fixture.componentRef.setInput('level', 'advanced');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('6-ply search');
  });

  it('displays the supplied difficulty when first rendered', async () => {
    const fixture = TestBed.createComponent(ComputerSetupComponent);
    fixture.componentRef.setInput('level', 'intermediate');
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('select').value).toBe('intermediate');
  });
});
