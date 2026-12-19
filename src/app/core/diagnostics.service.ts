import { Injectable, signal } from '@angular/core';

export const LOG_LEVELS = ['verbose', 'info', 'warning', 'error'] as const;
export type LogLevel = typeof LOG_LEVELS[number];
interface LogEntry { time: string; level: LogLevel; message: string }

@Injectable({ providedIn: 'root' })
export class DiagnosticsService {
  readonly levels = LOG_LEVELS;
  readonly enabled = signal<readonly LogLevel[]>([...LOG_LEVELS]);
  readonly entries = signal<readonly LogEntry[]>([]);

  initialize(): void {
    const saved = localStorage.getItem('xiangqi-log-levels');
    if (saved === null) return;
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed) || !parsed.every(level => LOG_LEVELS.some(valid => valid === level)) ||
        new Set(parsed).size !== parsed.length) throw new Error('Invalid saved diagnostic levels.');
    this.enabled.set(LOG_LEVELS.filter(level => parsed.includes(level)));
  }

  setEnabled(level: LogLevel, enabled: boolean): void {
    const next = LOG_LEVELS.filter(item => item === level ? enabled : this.enabled().includes(item));
    localStorage.setItem('xiangqi-log-levels', JSON.stringify(next));
    this.enabled.set(next);
  }

  log(level: LogLevel, message: string): void {
    if (!this.enabled().includes(level)) return;
    this.entries.update(entries => [...entries.slice(-299), { time: new Date().toISOString(), level, message }]);
  }

  text(): string {
    return this.entries().filter(entry => this.enabled().includes(entry.level))
      .map(entry => `${entry.time} [${entry.level.toUpperCase()}] ${entry.message}`).join('\n');
  }

  clear(): void { this.entries.set([]); }
}
