import { Injectable, inject, signal, type OnDestroy } from '@angular/core';
import { DiagnosticsService } from './diagnostics.service';

const MOVE_SOUND_GAIN = 0.5;

@Injectable({ providedIn: 'root' })
export class SoundService implements OnDestroy {
  readonly enabled = signal(true);
  private readonly diagnostics = inject(DiagnosticsService);
  private context?: AudioContext;
  private output?: GainNode;

  initialize(): void {
    const preference = localStorage.getItem('xiangqi-sound');
    if (preference !== null && preference !== 'on' && preference !== 'off') throw new Error('Invalid saved sound preference.');
    this.enabled.set(preference !== 'off');
    this.diagnostics.log('info', `Move sound ${this.enabled() ? 'enabled' : 'muted'}.`);
  }
  toggle(): void {
    const enabled = !this.enabled();
    localStorage.setItem('xiangqi-sound', enabled ? 'on' : 'off');
    this.enabled.set(enabled);
    this.diagnostics.log('info', `Move sound ${enabled ? 'enabled' : 'muted'}.`);
    if (this.context && this.output) this.output.gain.setValueAtTime(enabled ? MOVE_SOUND_GAIN : 0, this.context.currentTime);
  }
  async unlock(): Promise<void> {
    if (!this.enabled()) return;
    if (typeof AudioContext === 'undefined') throw new Error('This browser does not support Web Audio.');
    if (!this.context) {
      this.context = new AudioContext();
      this.diagnostics.log('info', `Move audio context created: state=${this.context.state}, sampleRate=${this.context.sampleRate}.`);
      this.output = this.context.createGain();
      this.output.gain.setValueAtTime(MOVE_SOUND_GAIN, this.context.currentTime);
      this.output.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') {
      this.diagnostics.log('verbose', 'Move audio resume requested.');
      await this.context.resume();
      this.diagnostics.log('info', `Move audio resume completed: state=${this.context.state}.`);
    }
  }
  play(capture: boolean): void {
    const context = this.context, output = this.output;
    // Audio is unlocked by a user gesture, never by loading or replaying a game.
    if (!this.enabled() || !context || !output || context.state !== 'running') {
      this.diagnostics.log('warning', `Move sound skipped: enabled=${this.enabled()}, state=${context?.state ?? 'not created'}.`);
      return;
    }
    this.diagnostics.log('verbose', `Playing ${capture ? 'capture' : 'move'} sound.`);
    const knock = (delay: number, frequency: number, volume: number, duration: number) => {
      const start = context.currentTime + delay;
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.4, start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(output);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(start);
      oscillator.stop(start + duration);
    };
    if (capture) {
      knock(0, 340, 0.5, 0.09);
      knock(0.055, 220, 0.35, 0.12);
    } else knock(0, 560, 0.4, 0.075);
  }
  ngOnDestroy(): void {
    void this.context?.close().catch(error => console.warn('Could not close move audio:', error));
  }
}
