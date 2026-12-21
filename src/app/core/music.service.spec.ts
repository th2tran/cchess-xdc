import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicService } from './music.service';

class MockBuffer {
  readonly duration = 17;
}
class MockSource {
  buffer?: MockBuffer;
  loop = false;
  onended: (() => void) | null = null;
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
  disconnect = vi.fn();
}
class MockGain {
  gain = { setValueAtTime: vi.fn() };
  connect = vi.fn();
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
  gains: MockGain[] = [];
  resume = vi.fn(async () => {
    if (MockAudioContext.holdResume) await new Promise<void>(resolve => { MockAudioContext.finishResume = resolve; });
    this.state = 'running';
  });
  close = vi.fn(async () => { this.state = 'closed'; });
  constructor() { MockAudioContext.instances.push(this); }
  createGain() { const gain = new MockGain(); this.gains.push(gain); return gain; }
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
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('starts one local track after unlock and independently persists mute', async () => {
    const music = TestBed.inject(MusicService);
    music.initialize();
    expect(MockAudioContext.instances).toHaveLength(0);
    await music.unlock();
    expect(MockAudioContext.instances).toHaveLength(0);
    music.setMatchActive(true);
    await Promise.all([music.unlock(), music.unlock()]);
    const context = MockAudioContext.instances[0];
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0].loop).toBe(false);
    expect(context.sources[0].start).toHaveBeenCalledOnce();
    expect(context.sources[0].buffer).toBe(context.buffers[0]);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('./sounds/background_1.mp3');

    const ended = context.sources[0].onended;
    music.toggle();
    ended?.();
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

  it('stops background music when a match ends and does not resume until the next match', async () => {
    const music = TestBed.inject(MusicService);
    await music.unlock();
    expect(MockAudioContext.instances).toHaveLength(0);

    music.setMatchActive(true);
    const context = MockAudioContext.instances[0];
    await vi.waitFor(() => expect(context.sources).toHaveLength(1));
    music.setMatchActive(false);
    expect(context.sources[0].stop).toHaveBeenCalledOnce();
    await music.unlock();
    expect(context.sources).toHaveLength(1);

    music.setMatchActive(true);
    await vi.waitFor(() => expect(context.sources).toHaveLength(2));
    music.ngOnDestroy();
  });

  it('restores, persists, and applies the selected music volume', async () => {
    preferences.set('xiangqi-music-volume', '42');
    const music = TestBed.inject(MusicService);
    music.initialize();
    expect(music.volume()).toBe(42);
    music.setMatchActive(true);
    const context = MockAudioContext.instances[0];
    await vi.waitFor(() => expect(context.sources).toHaveLength(1));
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.42, context.currentTime);

    music.setVolume(70);
    expect(preferences.get('xiangqi-music-volume')).toBe('70');
    expect(context.gains[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.7, context.currentTime);
    expect(() => music.setVolume(101)).toThrow('Music volume must be between 0 and 100.');
    music.ngOnDestroy();
  });

  it('shuffles all eight tracks and avoids repeats between cycles', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const paths = [
      './sounds/background_1.mp3', './sounds/background_8.mp3', './sounds/background_7.mp3',
      './sounds/background_6.mp3', './sounds/background_5.mp3', './sounds/background_4.mp3',
      './sounds/background_3.mp3', './sounds/background_2.mp3', './sounds/background_8.mp3',
      './sounds/background_7.mp3', './sounds/background_6.mp3', './sounds/background_5.mp3',
      './sounds/background_4.mp3', './sounds/background_3.mp3', './sounds/background_2.mp3',
      './sounds/background_1.mp3', './sounds/background_8.mp3',
    ];
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
    await music.unlock();
    const context = MockAudioContext.instances[0];
    for (let index = 0; index < paths.length; index++) {
      expect(fetch).toHaveBeenNthCalledWith(index + 1, paths[index]);
      expect(context.sources[index].loop).toBe(false);
      if (index < paths.length - 1) {
        context.sources[index].onended?.();
        await vi.waitFor(() => expect(context.sources).toHaveLength(index + 2));
      }
    }
    music.ngOnDestroy();
    expect(context.sources.at(-1)?.stop).toHaveBeenCalledOnce();
  });

  it('surfaces a failed automatic transition and retries the same track', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async (path: string) =>
      path.endsWith('background_2.mp3') && fail
        ? { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(1) }
        : { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
    await music.unlock();
    const context = MockAudioContext.instances[0];
    context.sources[0].onended?.();
    await vi.waitFor(() => expect(music.error()).toContain('HTTP 404'));
    expect(context.sources).toHaveLength(1);
    fail = false;
    await music.unlock();
    expect(fetch).toHaveBeenLastCalledWith('./sounds/background_2.mp3');
    expect(context.sources).toHaveLength(2);
    expect(music.error()).toBe('');
    music.ngOnDestroy();
  });

  it('switches to looping victory music and restores the playlist, respecting mute', async () => {
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
    await music.unlock();
    const context = MockAudioContext.instances[0];
    music.setCelebrating(true);
    expect(context.sources[0].stop).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(context.sources).toHaveLength(2));
    expect(fetch).toHaveBeenLastCalledWith('./sounds/tournament-victory.mp3');
    expect(context.sources[1].loop).toBe(true);
    music.setCelebrating(true);
    expect(context.sources).toHaveLength(2);
    music.toggle();
    expect(context.sources[1].stop).toHaveBeenCalledOnce();
    music.toggle();
    await music.unlock();
    expect(context.sources[2].loop).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    music.setCelebrating(false);
    await vi.waitFor(() => expect(context.sources).toHaveLength(4));
    expect(context.sources[2].stop).toHaveBeenCalledOnce();
    expect(context.sources[3].buffer).toBe(context.buffers[0]);
    expect(context.sources[3].loop).toBe(false);
    music.ngOnDestroy();
  });

  it('does not start victory music while muted and starts it after unmuting', async () => {
    const music = TestBed.inject(MusicService);
    music.toggle();
    music.setCelebrating(true);
    expect(MockAudioContext.instances).toHaveLength(0);
    music.toggle();
    await music.unlock();
    expect(fetch).toHaveBeenCalledExactlyOnceWith('./sounds/tournament-victory.mp3');
    expect(MockAudioContext.instances[0].sources[0].loop).toBe(true);
    music.ngOnDestroy();
  });

  it('does not start a victory track that finishes loading after the celebration ends', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path.endsWith('tournament-victory.mp3')) await pending;
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) };
    }));
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
    await music.unlock();
    const context = MockAudioContext.instances[0];
    music.setCelebrating(true);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    music.setCelebrating(false);
    await vi.waitFor(() => expect(context.sources).toHaveLength(2));
    finish();
    await vi.waitFor(() => expect(context.buffers).toHaveLength(2));
    expect(context.sources).toHaveLength(2);
    expect(context.sources[1].loop).toBe(false);
    music.ngOnDestroy();
  });

  it('reports victory music failures and retries on interaction', async () => {
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async (path: string) =>
      path.endsWith('tournament-victory.mp3') && fail
        ? { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(1) }
        : { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
    await music.unlock();
    music.setCelebrating(true);
    await vi.waitFor(() => expect(music.error()).toContain('Could not load tournament victory music: HTTP 404'));
    fail = false;
    await music.unlock();
    expect(music.error()).toBe('');
    expect(MockAudioContext.instances[0].sources[1].loop).toBe(true);
    music.ngOnDestroy();
  });

  it('does not start if muted while the recording is loading', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn(async () => {
      await pending;
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) };
    }));
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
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
    music.setMatchActive(true);
    await expect(music.unlock()).rejects.toThrow('HTTP 404');
    await expect(music.unlock()).rejects.toThrow('HTTP 404');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not start if muted while audio is resuming', async () => {
    MockAudioContext.holdResume = true;
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
    const starting = music.unlock();
    music.toggle();
    MockAudioContext.finishResume!();
    await starting;
    expect(MockAudioContext.instances[0].sources).toHaveLength(0);
  });

  it('retries a pending autoplay resume on interaction without creating duplicate loops', async () => {
    MockAudioContext.holdResume = true;
    const music = TestBed.inject(MusicService);
    music.setMatchActive(true);
    const context = MockAudioContext.instances[0];
    vi.spyOn(context, 'resume').mockImplementation(async () => {
      MockAudioContext.finishResume!();
      context.state = 'running';
    });
    await Promise.all([music.unlock(), music.unlock()]);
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
    music.setMatchActive(true);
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
