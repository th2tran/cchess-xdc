import { Injectable, inject, signal, type OnDestroy } from '@angular/core';
import { DiagnosticsService } from './diagnostics.service';

@Injectable({ providedIn: 'root' })
export class MusicService implements OnDestroy {
  readonly enabled = signal(true);
  private readonly diagnostics = inject(DiagnosticsService);
  private context?: AudioContext;
  private output?: GainNode;
  private buffer?: AudioBuffer;
  private loading?: Promise<AudioBuffer>;
  private source?: AudioBufferSourceNode;
  private destroyed = false;

  initialize(): void {
    const preference = localStorage.getItem('xiangqi-music');
    if (preference !== null && preference !== 'on' && preference !== 'off') {
      this.enabled.set(false);
      throw new Error('Invalid saved music preference.');
    }
    this.enabled.set(preference !== 'off');
    this.diagnostics.log('info', `Music ${this.enabled() ? 'enabled' : 'muted'}.`);
  }

  toggle(): void {
    const enabled = !this.enabled();
    localStorage.setItem('xiangqi-music', enabled ? 'on' : 'off');
    this.enabled.set(enabled);
    this.diagnostics.log('info', `Music ${enabled ? 'enabled' : 'muted'}.`);
    if (!enabled) this.stop();
  }

  async unlock(): Promise<void> {
    if (!this.enabled() || this.destroyed) return;
    await this.start();
  }

  private async start(): Promise<void> {
    if (typeof AudioContext === 'undefined') throw new Error('This browser does not support Web Audio.');
    if (!this.context) {
      this.context = new AudioContext();
      this.diagnostics.log('info', `Music audio context created: state=${this.context.state}, sampleRate=${this.context.sampleRate}.`);
    }
    const context = this.context;
    if (!this.output) {
      const output = context.createGain();
      output.gain.setValueAtTime(0.15, context.currentTime);
      output.connect(context.destination);
      this.output = output;
    }
    if (context.state === 'suspended') {
      this.diagnostics.log('verbose', 'Music audio resume requested; playback may require an interaction.');
      await context.resume();
      this.diagnostics.log('info', `Music audio resume completed: state=${context.state}.`);
    }
    if (!this.enabled() || this.destroyed) return;
    if (context.state !== 'running') throw new Error('The audio context could not be started.');
    if (this.source) return;
    if (!this.buffer) {
      this.loading ??= (async () => {
        const response = await fetch('./sounds/background.mp3');
        if (!response.ok) throw new Error(`Could not load background music: HTTP ${response.status}`);
        return context.decodeAudioData(await response.arrayBuffer());
      })().catch(error => {
        this.loading = undefined;
        throw error;
      });
      this.buffer = await this.loading;
    }
    if (!this.enabled() || this.destroyed || this.source) return;
    if (context.state !== 'running') throw new Error('The audio context could not be started.');
    const source = context.createBufferSource();
    source.buffer = this.buffer;
    source.loop = true;
    source.connect(this.output);
    source.start();
    this.source = source;
    this.diagnostics.log('info', `Music loop started: state=${context.state}.`);
  }

  private stop(): void {
    if (!this.source) return;
    this.source.stop();
    this.source.disconnect();
    this.source = undefined;
    this.diagnostics.log('info', 'Music loop stopped.');
  }

  ngOnDestroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stop();
    void this.context?.close().catch(error => console.warn('Could not close background music audio:', error));
  }
}
