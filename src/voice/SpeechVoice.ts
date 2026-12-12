import type { Node } from '../schema/node';
import type { Voice, VoiceEvents } from './Voice';

/** A speaker's speech settings, from the node schema. */
export type SpeakerVoice = NonNullable<Node['speakers'][number]['voice']>;

export type SpeechClip = {
  text: string;
  locale: 'en' | 'af';
  /** The speaker's pitch and rate; each defaults to 1. */
  voice?: SpeakerVoice;
};

const speechAvailable = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';

/**
 * Browser speech (`speechSynthesis`) with the speaker's pitch and rate and a language from the locale.
 * Unavailable speech, a constructor or `speak` that throws, and an utterance error all report `onError`.
 */
export class SpeechVoice implements Voice<SpeechClip> {
  private clip: SpeechClip | undefined;
  private events: VoiceEvents = {};
  private utterance: SpeechSynthesisUtterance | undefined;

  load(clip: SpeechClip, events: VoiceEvents): void {
    this.detach();
    this.clip = clip;
    this.events = events;
  }

  play(): Promise<void> {
    const clip = this.clip;
    const events = this.events;
    if (!clip) return Promise.resolve();
    if (!speechAvailable()) { events.onError?.(); return Promise.resolve(); }
    try {
      const utterance = new SpeechSynthesisUtterance(clip.text);
      utterance.lang = clip.locale === 'af' ? 'af-ZA' : 'en';
      utterance.pitch = clip.voice?.pitch ?? 1;
      utterance.rate = clip.voice?.rate ?? 1;
      utterance.onend = () => events.onEnded?.();
      utterance.onerror = () => events.onError?.();
      this.utterance = utterance;
      speechSynthesis.speak(utterance);
    } catch { events.onError?.(); }
    return Promise.resolve();
  }

  // Speech offers no Pause control (the machine has no pause from `speaking`) and has no position to move.
  pause(): void {}

  resume(): Promise<void> { return Promise.resolve(); }

  seek(): void {}

  /** Detaches the utterance and cancels the browser speech queue, which also ends speech started elsewhere in the Player. */
  stop(): void {
    this.detach();
    this.clip = undefined;
    this.events = {};
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }

  get positionMs(): undefined { return undefined; }

  get durationMs(): undefined { return undefined; }

  get paused(): boolean { return false; }

  private detach(): void {
    if (!this.utterance) return;
    this.utterance.onend = null;
    this.utterance.onerror = null;
    this.utterance = undefined;
  }
}
