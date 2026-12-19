import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundService } from './sound.service';

class Parameter {
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}
class Gain {
  gain = new Parameter();
  connect = vi.fn();
  disconnect = vi.fn();
}
class Oscillator {
  frequency = new Parameter();
  type = 'sine';
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
  onended?: () => void;
}
class MockAudioContext {
  static instances: MockAudioContext[] = [];
  state = 'suspended';
  currentTime = 1;
  destination = {};
  gains: Gain[] = [];
  oscillators: Oscillator[] = [];
  resume = vi.fn(async () => { this.state = 'running'; });
  close = vi.fn(async () => { this.state = 'closed'; });
  constructor() { MockAudioContext.instances.push(this); }
  createGain() { const gain = new Gain(); this.gains.push(gain); return gain; }
  createOscillator() { const oscillator = new Oscillator(); this.oscillators.push(oscillator); return oscillator; }
}
describe('SoundService', () => {
  let preferences: Map<string, string>;
  beforeEach(() => {
    preferences = new Map();
    MockAudioContext.instances = [];
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => preferences.get(key) ?? null,
      setItem: (key: string, value: string) => preferences.set(key, value),
    });
    vi.stubGlobal('AudioContext', MockAudioContext);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('waits for audio unlock and creates different move and capture sounds', async () => {
    const sound = TestBed.inject(SoundService);
    sound.initialize(); sound.play(false);
    expect(MockAudioContext.instances).toHaveLength(0);
    await sound.unlock();
    const context = MockAudioContext.instances[0];
    expect(context.resume).toHaveBeenCalledOnce();
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.5, context.currentTime);
    sound.play(false);
    expect(context.oscillators).toHaveLength(1);
    sound.play(true);
    expect(context.oscillators).toHaveLength(3);
    for (const oscillator of context.oscillators) {
      expect(oscillator.start).toHaveBeenCalledOnce();
      expect(oscillator.stop).toHaveBeenCalledOnce();
      oscillator.onended?.();
      expect(oscillator.disconnect).toHaveBeenCalledOnce();
    }
  });
  it('persists mute, silences playback immediately, and never replays muted moves', async () => {
    const sound = TestBed.inject(SoundService);
    await sound.unlock();
    const context = MockAudioContext.instances[0];
    sound.toggle();
    sound.play(true);
    expect(sound.enabled()).toBe(false);
    expect(preferences.get('xiangqi-sound')).toBe('off');
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0, context.currentTime);
    expect(context.oscillators).toHaveLength(0);
    sound.toggle();
    await sound.unlock();
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.5, context.currentTime);
    expect(context.oscillators).toHaveLength(0);
    sound.play(false);
    expect(context.oscillators).toHaveLength(1);
    sound.ngOnDestroy();
    expect(context.close).toHaveBeenCalledOnce();
  });
  it('restores muted preferences without opening audio and surfaces unsupported audio', async () => {
    const sound = TestBed.inject(SoundService);
    preferences.set('xiangqi-sound', 'off');
    sound.initialize();
    await sound.unlock();
    expect(MockAudioContext.instances).toHaveLength(0);
    sound.toggle();
    vi.stubGlobal('AudioContext', undefined);
    await expect(sound.unlock()).rejects.toThrow('does not support Web Audio');
  });
});
