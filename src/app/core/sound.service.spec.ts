import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundService } from './sound.service';

class Gain {
  gain = { setValueAtTime: vi.fn() };
  connect = vi.fn();
  disconnect = vi.fn();
}
class BufferSource {
  buffer?: { duration: number; id: number };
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
  sampleRate = 44100;
  destination = {};
  gains: Gain[] = [];
  sources: BufferSource[] = [];
  resume = vi.fn(async () => { this.state = 'running'; });
  close = vi.fn(async () => { this.state = 'closed'; });
  decodeAudioData = vi.fn(async (data: ArrayBuffer) => ({ duration: data.byteLength / 10, id: data.byteLength }));
  constructor() { MockAudioContext.instances.push(this); }
  createGain() { const gain = new Gain(); this.gains.push(gain); return gain; }
  createBufferSource() { const source = new BufferSource(); this.sources.push(source); return source; }
}
describe('SoundService', () => {
  let preferences: Map<string, string>;
  let moveData: ArrayBuffer;
  let captureData: ArrayBuffer;
  beforeEach(() => {
    preferences = new Map();
    moveData = new ArrayBuffer(1);
    captureData = new ArrayBuffer(2);
    MockAudioContext.instances = [];
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => preferences.get(key) ?? null,
      setItem: (key: string, value: string) => preferences.set(key, value),
    });
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('fetch', vi.fn(async (path: string) => ({
      ok: true, arrayBuffer: async () => path.endsWith('/move.wav') ? moveData :
        path.endsWith('/capture.wav') ? captureData :
        new ArrayBuffer(path.endsWith('/checkmate.wav') ? 3 : 4),
    })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('loads the recordings once and plays the matching sound for each move', async () => {
    const sound = TestBed.inject(SoundService);
    sound.initialize();
    await sound.play(false);
    expect(MockAudioContext.instances).toHaveLength(0);
    const unlocking = sound.unlock();
    const playing = sound.play(false);
    await Promise.all([unlocking, playing]);
    const context = MockAudioContext.instances[0];
    expect(context.resume).toHaveBeenCalledOnce();
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.5, context.currentTime);
    expect(context.sources[0].buffer?.id).toBe(1);
    await sound.play(true);
    expect(context.sources[1].buffer?.id).toBe(2);
    expect(fetch).toHaveBeenCalledTimes(4);
    for (const source of context.sources) {
      expect(source.start).toHaveBeenCalledOnce();
      source.onended?.();
      expect(source.disconnect).toHaveBeenCalledOnce();
    }
  });
  it('restores, persists, and applies the selected move sound volume', async () => {
    preferences.set('xiangqi-sound-volume', '35');
    const sound = TestBed.inject(SoundService);
    sound.initialize();
    expect(sound.volume()).toBe(35);
    await sound.unlock();
    const context = MockAudioContext.instances[0];
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.35, context.currentTime);

    sound.setVolume(70);
    expect(preferences.get('xiangqi-sound-volume')).toBe('70');
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.7, context.currentTime);
    sound.toggle();
    sound.setVolume(20);
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0, context.currentTime);
    sound.toggle();
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.2, context.currentTime);
    expect(() => sound.setVolume(-1)).toThrow('Sound volume must be between 0 and 100.');
  });
  it('schedules checkmate and celebration after the final move and cancels them on mute', async () => {
    const sound = TestBed.inject(SoundService);
    await sound.unlock();
    await sound.play(true, true);
    const context = MockAudioContext.instances[0];
    expect(context.sources.map(source => source.buffer?.id)).toEqual([2, 3, 4]);
    expect(context.sources[0].start).toHaveBeenCalledWith(1);
    expect(context.sources[1].start).toHaveBeenCalledWith(1.2);
    expect(context.sources[2].start).toHaveBeenCalledWith(1.5);
    sound.toggle();
    for (const source of context.sources) expect(source.stop).toHaveBeenCalledOnce();
    sound.toggle();
    expect(context.sources).toHaveLength(3);
  });
  it('persists mute, silences playback immediately, and never replays muted moves', async () => {
    const sound = TestBed.inject(SoundService);
    await sound.unlock();
    const context = MockAudioContext.instances[0];
    sound.toggle();
    await sound.play(true);
    expect(sound.enabled()).toBe(false);
    expect(preferences.get('xiangqi-sound')).toBe('off');
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0, context.currentTime);
    expect(context.sources).toHaveLength(0);
    sound.toggle();
    await sound.unlock();
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.5, context.currentTime);
    await sound.play(false);
    expect(context.sources).toHaveLength(1);
    sound.ngOnDestroy();
    expect(context.close).toHaveBeenCalledOnce();
  });
  it('does not replay a pending move after muting and unmuting', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn(async () => {
      await pending;
      return { ok: true, arrayBuffer: async () => moveData };
    }));
    const sound = TestBed.inject(SoundService);
    const unlocking = sound.unlock();
    const playing = sound.play(false);
    sound.toggle();
    sound.toggle();
    finish();
    await Promise.all([unlocking, playing]);
    expect(MockAudioContext.instances[0].sources).toHaveLength(0);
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
  it('reports failed recording loads and retries on the next unlock', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    const sound = TestBed.inject(SoundService);
    await expect(sound.unlock()).rejects.toThrow('HTTP 404');
    await expect(sound.unlock()).rejects.toThrow('HTTP 404');
    expect(fetch).toHaveBeenCalledTimes(8);
  });
});
