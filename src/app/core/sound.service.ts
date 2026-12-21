import { Injectable, inject, signal, type OnDestroy } from '@angular/core';
import { DiagnosticsService } from './diagnostics.service';

const DEFAULT_VOLUME = 50;

@Injectable({ providedIn: 'root' })
export class SoundService implements OnDestroy {
  readonly enabled = signal(true);
  readonly volume = signal(DEFAULT_VOLUME);
  private readonly diagnostics = inject(DiagnosticsService);
  private context?: AudioContext;
  private output?: GainNode;
  private ready?: Promise<void>;
  private sounds?: { move: AudioBuffer; capture: AudioBuffer; checkmate: AudioBuffer; celebration: AudioBuffer };
  private readonly sources = new Set<AudioBufferSourceNode>();
  private muteGeneration = 0;

  initialize(): void {
    const preference = localStorage.getItem('xiangqi-sound');
    const savedVolume = localStorage.getItem('xiangqi-sound-volume');
    if (preference !== null && preference !== 'on' && preference !== 'off') throw new Error('Invalid saved sound preference.');
    if (savedVolume !== null && !/^(0|[1-9]\d?|100)$/.test(savedVolume)) {
      throw new Error('Invalid saved sound volume.');
    }
    this.enabled.set(preference !== 'off');
    if (savedVolume !== null) this.volume.set(Number(savedVolume));
    this.diagnostics.log('info', `Move sound ${this.enabled() ? 'enabled' : 'muted'}.`);
  }
  setVolume(volume: number): void {
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) throw new Error('Sound volume must be between 0 and 100.');
    localStorage.setItem('xiangqi-sound-volume', String(volume));
    this.volume.set(volume);
    if (this.context && this.output) {
      this.output.gain.setValueAtTime(this.enabled() ? volume / 100 : 0, this.context.currentTime);
    }
  }
  toggle(): void {
    const enabled = !this.enabled();
    localStorage.setItem('xiangqi-sound', enabled ? 'on' : 'off');
    this.enabled.set(enabled);
    if (!enabled) {
      this.muteGeneration++;
      for (const source of this.sources) source.stop();
    }
    this.diagnostics.log('info', `Move sound ${enabled ? 'enabled' : 'muted'}.`);
    if (this.context && this.output) this.output.gain.setValueAtTime(enabled ? this.volume() / 100 : 0, this.context.currentTime);
  }
  async unlock(): Promise<void> {
    if (!this.enabled()) return;
    if (typeof AudioContext === 'undefined') throw new Error('This browser does not support Web Audio.');
    if (!this.context) {
      this.context = new AudioContext();
      this.diagnostics.log('info', `Move audio context created: state=${this.context.state}, sampleRate=${this.context.sampleRate}.`);
      this.output = this.context.createGain();
      this.output.gain.setValueAtTime(this.volume() / 100, this.context.currentTime);
      this.output.connect(this.context.destination);
    }
    const context = this.context;
    if (!this.ready) {
      this.ready = (async () => {
        const resume = context.state === 'suspended' ? context.resume() : Promise.resolve();
        const load = async (path: string) => {
          const response = await fetch(path);
          if (!response.ok) throw new Error(`Could not load ${path}: HTTP ${response.status}`);
          return context.decodeAudioData(await response.arrayBuffer());
        };
        const [move, capture, checkmate, celebration] = await Promise.all([
          load('./sounds/move.wav'), load('./sounds/capture.wav'),
          load('./sounds/checkmate.wav'), load('./sounds/celebration.mp3'), resume,
        ]);
        if (context.state !== 'running') throw new Error('The move audio context could not be started.');
        this.sounds = { move, capture, checkmate, celebration };
        this.diagnostics.log('info', 'Move audio ready.');
      })().catch(error => {
        this.ready = undefined;
        throw error;
      });
    } else if (context.state === 'suspended' && this.sounds) {
      await context.resume();
    }
    await this.ready;
  }
  async play(capture: boolean, checkmate = false): Promise<void> {
    const context = this.context, output = this.output;
    // Audio is unlocked by a user gesture, never by loading or replaying a game.
    if (!this.enabled() || !context || !output || !this.ready) {
      this.diagnostics.log('warning', `Move sound skipped: enabled=${this.enabled()}, state=${context?.state ?? 'not created'}.`);
      return;
    }
    const generation = this.muteGeneration;
    await this.ready;
    if (!this.enabled() || generation !== this.muteGeneration || context.state !== 'running' || !this.sounds) return;
    this.diagnostics.log('verbose', `Playing ${capture ? 'capture' : 'move'} sound.`);
    const buffers = [capture ? this.sounds.capture : this.sounds.move];
    if (checkmate) buffers.push(this.sounds.checkmate, this.sounds.celebration);
    let start = context.currentTime;
    for (const buffer of buffers) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      this.sources.add(source);
      source.onended = () => { source.disconnect(); this.sources.delete(source); };
      source.start(start);
      start += buffer.duration;
    }
  }
  ngOnDestroy(): void {
    void this.context?.close().catch(error => console.warn('Could not close move audio:', error));
  }
}
