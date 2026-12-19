import { Component, input, output } from '@angular/core';
import { levels, type Level, type Side } from '../../core/game';

@Component({ selector: 'app-computer-setup', standalone: true, templateUrl: './computer-setup.component.html' })
export class ComputerSetupComponent {
  readonly level = input<Level>('beginner');
  readonly side = input<Side>('black');
  readonly levelChanged = output<Level>();
  readonly sideChanged = output<Side>();
  readonly difficulties = Object.keys(levels) as Level[];
  get searchDescription(): string { return `${levels[this.level()].depth}-ply search · up to ${levels[this.level()].milliseconds / 1000}s`; }
  selectLevel(value: string): void {
    if (value === 'beginner' || value === 'intermediate' || value === 'advanced') this.levelChanged.emit(value);
  }
  selectSide(value: string): void {
    if (value === 'red' || value === 'black') this.sideChanged.emit(value);
  }
}
