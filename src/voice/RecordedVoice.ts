import type { Voice, VoiceEvents } from './Voice';

export type RecordedClip = { url: string };

/** A recorded clip on an `HTMLAudioElement`. One element per `load`; `resume` and `seek` reuse it; `stop` releases it. */
export class RecordedVoice implements Voice<RecordedClip> {
  private element: HTMLAudioElement | undefined;

  load(clip: RecordedClip, events: VoiceEvents): void {
    this.stop();
    const element = new Audio(clip.url);
    element.onplay = () => events.onPlaying?.();
    element.ontimeupdate = () => events.onTime?.();
    element.onpause = () => events.onPause?.(Boolean(element.ended));
    element.onended = () => events.onEnded?.();
    element.onerror = () => events.onError?.();
    this.element = element;
  }

  play(): Promise<void> {
    return this.element ? this.element.play() : Promise.resolve();
  }

  pause(): void {
    this.element?.pause();
  }

  resume(): Promise<void> {
    return this.play();
  }

  seek(positionMs: number): void {
    if (this.element) this.element.currentTime = positionMs / 1000;
  }

  stop(): void {
    const element = this.element;
    this.element = undefined;
    if (!element) return;
    element.pause();
    element.onplay = null;
    element.ontimeupdate = null;
    element.onpause = null;
    element.onended = null;
    element.onerror = null;
    // Releasing the source stops any download. Guarded because test doubles may not implement these.
    if (typeof element.removeAttribute === 'function') element.removeAttribute('src');
    if (typeof element.load === 'function') element.load();
  }

  get positionMs(): number | undefined {
    return this.element ? this.element.currentTime * 1000 : undefined;
  }

  get durationMs(): number | undefined {
    const duration = this.element?.duration;
    return duration !== undefined && Number.isFinite(duration) && duration > 0 ? duration * 1000 : undefined;
  }

  get paused(): boolean {
    return Boolean(this.element?.paused);
  }
}
