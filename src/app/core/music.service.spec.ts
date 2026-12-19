import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicService } from './music.service';

class MockBuffer {
  readonly duration = 17;
}
class MockSource {
  buffer?: MockBuffer;
  loop = false;
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
  disconnect = vi.fn();
}
class MockAudioContext {
  static instances: MockAudioContext[] = [];
  static holdResume = false;
  static finishResume?: () => void;
  state = 'suspended';
  sampleRate = 44100;
  currentTime = 0;
  destination = {};
  sources: MockSource[] = [];
  buffers: MockBuffer[] = [];
  resume = vi.fn(async () => {
    if (MockAudioContext.holdResume) await new Promise<void>(resolve => { MockAudioContext.finishResume = resolve; });
    this.state = 'running';
  });
  close = vi.fn(async () => { this.state = 'closed'; });
  constructor() { MockAudioContext.instances.push(this); }
  createGain() { return { gain: { setValueAtTime: vi.fn() }, connect: vi.fn() }; }
  decodeAudioData = vi.fn(async (_data: ArrayBuffer) => {
    const buffer = new MockBuffer();
    this.buffers.push(buffer);
    return buffer;
  });
  createBufferSource() { const source = new MockSource(); this.sources.push(source); return source; }
}

describe('MusicService', () => {
  let preferences: Map<string, string>;
  beforeEach(() => {
    preferences = new Map();
    MockAudioContext.instances = [];
    MockAudioContext.holdResume = false;
    MockAudioContext.finishResume = undefined;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => preferences.get(key) ?? null,
      setItem: (key: string, value: string) => preferences.set(key, value),
    });
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, arrayBuffer: async () => new ArrayBuffer(1),
    })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts one continuous local loop after unlock and independently persists mute', async () => {
    const music = TestBed.inject(MusicService);
    music.initialize();
    expect(MockAudioContext.instances).toHaveLength(0);
    await Promise.all([music.unlock(), music.unlock()]);
    const context = MockAudioContext.instances[0];
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0].loop).toBe(true);
    expect(context.sources[0].start).toHaveBeenCalledOnce();
    expect(context.sources[0].buffer).toBe(context.buffers[0]);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('./sounds/background.mp3');

    music.toggle();
    expect(preferences.get('xiangqi-music')).toBe('off');
    expect(context.sources[0].stop).toHaveBeenCalledOnce();
    await music.unlock();
    expect(context.sources).toHaveLength(1);
    music.toggle();
    await music.unlock();
    expect(preferences.get('xiangqi-music')).toBe('on');
    expect(context.sources).toHaveLength(2);
    expect(context.buffers).toHaveLength(1);
    music.ngOnDestroy();
    expect(context.sources[1].stop).toHaveBeenCalledOnce();
    expect(context.close).toHaveBeenCalledOnce();
  });

  it('does not start if muted while the recording is loading', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn(async () => {
      await pending;
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) };
    }));
    const music = TestBed.inject(MusicService);
    const starting = music.unlock();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    music.toggle();
    finish();
    await starting;
    expect(MockAudioContext.instances[0].sources).toHaveLength(0);
    music.toggle();
    await music.unlock();
    expect(MockAudioContext.instances[0].sources).toHaveLength(1);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('reports a failed recording load and retries on the next unlock', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    const music = TestBed.inject(MusicService);
    await expect(music.unlock()).rejects.toThrow('HTTP 404');
    await expect(music.unlock()).rejects.toThrow('HTTP 404');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not start if muted while audio is resuming', async () => {
    MockAudioContext.holdResume = true;
    const music = TestBed.inject(MusicService);
    const starting = music.unlock();
    music.toggle();
    MockAudioContext.finishResume!();
    await starting;
    expect(MockAudioContext.instances[0].sources).toHaveLength(0);
  });

  it('retries a pending autoplay resume on interaction without creating duplicate loops', async () => {
    MockAudioContext.holdResume = true;
    const music = TestBed.inject(MusicService);
    const autoplay = music.unlock();
    const context = MockAudioContext.instances[0];
    vi.spyOn(context, 'resume').mockImplementation(async () => {
      MockAudioContext.finishResume!();
      context.state = 'running';
    });
    const interaction = music.unlock();
    await Promise.all([autoplay, interaction]);
    expect(context.resume).toHaveBeenCalledTimes(2);
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0].start).toHaveBeenCalledOnce();
  });

  it('restores a muted preference and reports unavailable audio', async () => {
    const music = TestBed.inject(MusicService);
    preferences.set('xiangqi-music', 'off');
    music.initialize();
    await music.unlock();
    expect(MockAudioContext.instances).toHaveLength(0);
    music.toggle();
    vi.stubGlobal('AudioContext', undefined);
    await expect(music.unlock()).rejects.toThrow('does not support Web Audio');
  });

  it('does not start music with an invalid saved preference', async () => {
    const music = TestBed.inject(MusicService);
    preferences.set('xiangqi-music', 'invalid');
    expect(() => music.initialize()).toThrow('Invalid saved music preference');
    await music.unlock();
    expect(MockAudioContext.instances).toHaveLength(0);
    music.toggle();
    expect(preferences.get('xiangqi-music')).toBe('on');
  });
});
