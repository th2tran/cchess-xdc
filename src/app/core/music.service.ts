import { Injectable, inject, signal, type OnDestroy } from '@angular/core';
import { DiagnosticsService } from './diagnostics.service';

const PLAYLIST = [
  './sounds/background_1.mp3',
  './sounds/background_2.mp3',
  './sounds/background_3.mp3',
  './sounds/background_4.mp3',
  './sounds/background_5.mp3',
  './sounds/background_6.mp3',
  './sounds/background_7.mp3',
  './sounds/background_8.mp3',
] as const;
const TOURNAMENT_VICTORY = './sounds/tournament-victory.mp3';
const DEFAULT_VOLUME = 15;

@Injectable({ providedIn: 'root' })
export class MusicService implements OnDestroy {
  readonly enabled = signal(true);
  readonly volume = signal(DEFAULT_VOLUME);
  readonly error = signal('');
  private readonly diagnostics = inject(DiagnosticsService);
  private context?: AudioContext;
  private output?: GainNode;
  private buffer?: AudioBuffer;
  private loading?: Promise<AudioBuffer>;
  private victoryBuffer?: AudioBuffer;
  private victoryLoading?: Promise<AudioBuffer>;
  private source?: AudioBufferSourceNode;
  private matchActive = false;
  private celebrating = false;
  private generation = 0;
  private track = 0;
  private remainingTracks = PLAYLIST.map((_, index) => index).slice(1);
  private destroyed = false;

  initialize(): void {
    const preference = localStorage.getItem('xiangqi-music');
    const savedVolume = localStorage.getItem('xiangqi-music-volume');
    if (preference !== null && preference !== 'on' && preference !== 'off') {
      this.enabled.set(false);
      throw new Error('Invalid saved music preference.');
    }
    if (savedVolume !== null && !/^(0|[1-9]\d?|100)$/.test(savedVolume)) {
      throw new Error('Invalid saved music volume.');
    }
    this.enabled.set(preference !== 'off');
    if (savedVolume !== null) this.volume.set(Number(savedVolume));
    this.diagnostics.log('info', `Music ${this.enabled() ? 'enabled' : 'muted'}.`);
  }

  setVolume(volume: number): void {
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) throw new Error('Music volume must be between 0 and 100.');
    localStorage.setItem('xiangqi-music-volume', String(volume));
    this.volume.set(volume);
    if (this.context && this.output) this.output.gain.setValueAtTime(volume / 100, this.context.currentTime);
  }

  toggle(): void {
    const enabled = !this.enabled();
    localStorage.setItem('xiangqi-music', enabled ? 'on' : 'off');
    this.enabled.set(enabled);
    this.generation++;
    this.diagnostics.log('info', `Music ${enabled ? 'enabled' : 'muted'}.`);
    if (!enabled) { this.error.set(''); this.stop(); }
  }

  async unlock(): Promise<void> {
    if (!this.enabled() || this.destroyed || (!this.matchActive && !this.celebrating)) return;
    await this.start();
  }

  setMatchActive(active: boolean): void {
    if (this.matchActive === active || this.destroyed) return;
    this.matchActive = active;
    if (this.celebrating) return;
    this.generation++;
    this.stop();
    const generation = this.generation;
    if (active && this.enabled()) void this.start().catch(error => this.reportError(error, generation));
  }

  setCelebrating(celebrating: boolean, resume = true): void {
    if (this.celebrating === celebrating || this.destroyed) return;
    this.celebrating = celebrating;
    this.generation++;
    this.stop();
    const generation = this.generation;
    if (resume && this.enabled() && (this.matchActive || celebrating)) {
      void this.start().catch(error => this.reportError(error, generation));
    }
  }

  private async start(): Promise<void> {
    const generation = this.generation;
    try { await this.startCurrent(generation); }
    catch (error) {
      if (generation === this.generation && this.enabled() && !this.destroyed) throw error;
    }
  }

  private async startCurrent(generation: number): Promise<void> {
    if (typeof AudioContext === 'undefined') throw new Error('This browser does not support Web Audio.');
    if (!this.context) {
      this.context = new AudioContext();
      this.diagnostics.log('info', `Music audio context created: state=${this.context.state}, sampleRate=${this.context.sampleRate}.`);
    }
    const context = this.context;
    if (!this.output) {
      const output = context.createGain();
      output.gain.setValueAtTime(this.volume() / 100, context.currentTime);
      output.connect(context.destination);
      this.output = output;
    }
    if (context.state === 'suspended') {
      this.diagnostics.log('verbose', 'Music audio resume requested; playback may require an interaction.');
      await context.resume();
      this.diagnostics.log('info', `Music audio resume completed: state=${context.state}.`);
    }
    if (generation !== this.generation || !this.enabled() || this.destroyed ||
        (!this.matchActive && !this.celebrating)) return;
    if (context.state !== 'running') throw new Error('The audio context could not be started.');
    if (this.source) return;
    const celebrating = this.celebrating;
    let buffer: AudioBuffer;
    if (celebrating) {
      this.victoryLoading ??= (async () => {
        const response = await fetch(TOURNAMENT_VICTORY);
        if (!response.ok) throw new Error(`Could not load tournament victory music: HTTP ${response.status}`);
        return context.decodeAudioData(await response.arrayBuffer());
      })().catch(error => {
        this.victoryLoading = undefined;
        throw error;
      });
      this.victoryBuffer ??= await this.victoryLoading;
      buffer = this.victoryBuffer;
    } else {
      this.loading ??= (async () => {
        const response = await fetch(PLAYLIST[this.track]);
        if (!response.ok) throw new Error(`Could not load background music: HTTP ${response.status}`);
        return context.decodeAudioData(await response.arrayBuffer());
      })().catch(error => {
        this.loading = undefined;
        throw error;
      });
      this.buffer ??= await this.loading;
      buffer = this.buffer;
    }
    if (generation !== this.generation || !this.enabled() || this.destroyed || this.source ||
        (!this.matchActive && !this.celebrating)) return;
    if (context.state !== 'running') throw new Error('The audio context could not be started.');
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = celebrating;
    source.connect(this.output);
    source.onended = () => {
      if (this.source !== source) return;
      this.source = undefined;
      source.onended = null;
      source.disconnect();
      if (celebrating) return;
      this.buffer = undefined;
      this.loading = undefined;
      if (!this.enabled() || this.destroyed || !this.matchActive) return;
      if (!this.remainingTracks.length) this.remainingTracks = PLAYLIST.map((_, index) => index);
      const choices = this.remainingTracks.filter(index => index !== this.track);
      this.track = choices[Math.floor(Math.random() * choices.length)];
      this.remainingTracks.splice(this.remainingTracks.indexOf(this.track), 1);
      void this.start().catch(error => this.reportError(error, generation));
    };
    source.start();
    this.source = source;
    this.error.set('');
    this.diagnostics.log('info', celebrating
      ? `Tournament victory music started: state=${context.state}.`
      : `Music track started: track=${this.track + 1}/${PLAYLIST.length}, state=${context.state}.`);
  }

  private reportError(error: unknown, generation: number): void {
    if (generation !== this.generation || !this.enabled() || this.destroyed) return;
    const message = `Music unavailable: ${error instanceof Error ? error.message : String(error)}`;
    this.error.set(message);
    this.diagnostics.log('error', message);
  }

  private stop(): void {
    if (!this.source) return;
    const source = this.source;
    this.source = undefined;
    source.onended = null;
    source.stop();
    source.disconnect();
    this.diagnostics.log('info', 'Music track stopped.');
  }

  ngOnDestroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stop();
    void this.context?.close().catch(error => console.warn('Could not close background music audio:', error));
  }
}
