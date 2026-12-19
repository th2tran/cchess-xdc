import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiagnosticsService } from './diagnostics.service';

describe('DiagnosticsService', () => {
  let preferences: Map<string, string>;
  beforeEach(() => {
    preferences = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => preferences.get(key) ?? null,
      setItem: (key: string, value: string) => preferences.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('saves independent levels and keeps entries only in memory', () => {
    const diagnostics = TestBed.inject(DiagnosticsService);
    diagnostics.initialize();
    diagnostics.log('info', 'Started');
    diagnostics.setEnabled('info', false);
    diagnostics.log('info', 'Not recorded');
    diagnostics.log('error', 'Audio failed');
    expect(diagnostics.text()).toContain('[ERROR] Audio failed');
    expect(diagnostics.text()).not.toContain('Started');
    expect(preferences.get('xiangqi-log-levels')).toBe('["verbose","warning","error"]');
    expect(preferences.size).toBe(1);

    const reopened = new DiagnosticsService();
    reopened.initialize();
    expect(reopened.enabled()).toEqual(['verbose', 'warning', 'error']);
    expect(reopened.text()).toBe('');
    diagnostics.setEnabled('info', true);
    expect(diagnostics.text()).toContain('Started');
    expect(diagnostics.text()).not.toContain('Not recorded');
    diagnostics.clear();
    expect(diagnostics.text()).toBe('');
  });

  it('bounds the log and rejects invalid saved levels', () => {
    const diagnostics = TestBed.inject(DiagnosticsService);
    for (let i = 0; i < 305; i++) diagnostics.log('verbose', `entry ${i}`);
    expect(diagnostics.entries()).toHaveLength(300);
    expect(diagnostics.entries()[0].message).toBe('entry 5');
    preferences.set('xiangqi-log-levels', '["error","error"]');
    expect(() => diagnostics.initialize()).toThrow('Invalid saved diagnostic levels');
  });

  it('does not change enabled levels if saving fails', () => {
    const diagnostics = TestBed.inject(DiagnosticsService);
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('Storage unavailable'); } });
    expect(() => diagnostics.setEnabled('info', false)).toThrow('Storage unavailable');
    expect(diagnostics.enabled()).toContain('info');
  });
});
