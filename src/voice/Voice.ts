/** What a voice reports. Every callback belongs to the clip passed to the latest `load`; `stop` and the next `load` detach them. */
export type VoiceEvents = {
  /** Output actually started (the media `play` event). */
  onPlaying?: () => void;
  /** The position moved (the media `timeupdate` event). */
  onTime?: () => void;
  /** The output paused (the media `pause` event), whether or not it was requested. `ended` is the element's own `ended` flag at that moment: browsers fire `pause` at the natural end. */
  onPause?: (ended: boolean) => void;
  /** The clip or utterance reached its natural end. */
  onEnded?: () => void;
  /** The clip or utterance cannot play. */
  onError?: () => void;
};

/**
 * One way of saying a line: a recorded clip or browser speech. `NarrationPlayer` decides which voice to use
 * and when; a voice only does what it is told and reports what happened.
 */
export interface Voice<Clip> {
  /** Prepares `clip`, releasing whatever was loaded before. Does not start output. */
  load(clip: Clip, events: VoiceEvents): void;
  /** Starts output. Rejects with the browser's reason when it cannot start. */
  play(): Promise<void>;
  /** Pauses and keeps the position. */
  pause(): void;
  /** Continues from the kept position without reloading. */
  resume(): Promise<void>;
  /** Moves the position; does not start output. */
  seek(positionMs: number): void;
  /** Ends output and releases what `load` prepared. */
  stop(): void;
  /** Current position, when the voice has one. */
  readonly positionMs: number | undefined;
  /** Length of the loaded clip, once known. */
  readonly durationMs: number | undefined;
  /** Whether the output reports itself paused. */
  readonly paused: boolean;
}
