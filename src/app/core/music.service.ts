import { Injectable, inject, signal, type OnDestroy } from '@angular/core';
import { DiagnosticsService } from './diagnostics.service';

const NOTES = [
  293.66, 369.99, 440, 369.99, 329.63, 293.66, 246.94, 0,
  293.66, 329.63, 369.99, 440, 493.88, 440, 369.99, 0,
  587.33, 493.88, 440, 369.99, 440, 329.63, 293.66, 0,
  246.94, 293.66, 329.63, 369.99, 329.63, 293.66, 293.66, 0,
];
const STEP_SECONDS = 0.55;

function createMusic(context: AudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.ceil(NOTES.length * STEP_SECONDS * rate), rate);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const note = (frequency: number, start: number, duration: number, volume: number, pan: number, decay: number) => {
    const first = Math.round(start * rate);
    const end = Math.min(buffer.length, first + Math.round(duration * rate));
    for (let i = first; i < end; i++) {
      const time = (i - first) / rate;
      const envelope = Math.min(1, time / 0.02, (duration - time) / 0.08) * Math.exp(-decay * time);
      const phase = 2 * Math.PI * frequency * time;
      const sample = volume * envelope * (Math.sin(phase) + 0.25 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase)) / 1.37;
      left[i] += sample * (1 - pan);
      right[i] += sample * pan;
    }
  };
  NOTES.forEach((frequency, index) => {
    if (frequency) note(frequency, index * STEP_SECONDS, 1.1, 0.45, index % 2 ? 0.65 : 0.35, 2.5);
  });
  [146.83, 123.47, 164.81, 146.83].forEach((frequency, index) => {
    note(frequency, index * 8 * STEP_SECONDS, 3.2, 0.23, 0.5, 0.8);
  });
  for (let i = 0; i < buffer.length; i++) {
    const fade = Math.min(1, i / (rate * 0.05), (buffer.length - 1 - i) / (rate * 0.3));
    left[i] *= fade;
    right[i] *= fade;
  }
  return buffer;
}

@Injectable({ providedIn: 'root' })
export class MusicService implements OnDestroy {
  readonly enabled = signal(true);
  private readonly diagnostics = inject(DiagnosticsService);
  private context?: AudioContext;
  private output?: GainNode;
  private buffer?: AudioBuffer;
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
      output.gain.setValueAtTime(0.25, context.currentTime);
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
    this.buffer ??= createMusic(context);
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
