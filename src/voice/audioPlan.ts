/**
 * Plans which voice each displayed line of a scene may use, before anything plays. Pure: no DOM, no React, no audio.
 * Player audio spec (`.kiro/specs/player-audio`), task 1.1; requirements 2.1 to 2.5, 2.8, 3.4 to 3.6 and 4.7.
 *
 * The rules:
 * - Narration is allowed only when the scene has no video, or its video is classified `silent`. Any other video
 *   (unclassified, `baked_audio`, or a classification that is not exactly a valid `silent` one) may carry speech, so its
 *   sound owns the foreground and no line is narrated.
 * - Each line gets at most one voice: its recorded clip when it has one, otherwise browser speech when speech is
 *   permitted, otherwise none. A line with a clip is never planned for speech, and a line whose clip has failed stays
 *   silent with its text (read-to-me-pilot 8.3). Whether speech may ever replace a failed clip is open decision O3.
 *
 * Nothing reads a video classification from content yet: the Story field is a proposal (O1), and the Step field and
 * its normaliser are task 6.1. Until then every video reaches this function unclassified.
 */

/**
 * A video's audio classification, as the normaliser (task 6.1) will produce it. `undefined` means unclassified.
 * Hand-written for now because no schema carries it; task 6.1 replaces it with the type inferred from that schema.
 */
export type VideoAudio =
  | { trackMode: 'silent' }
  | { trackMode: 'baked_audio'; contains: Array<'speech' | 'music' | 'effects'>; speechLanguage?: string }
  | undefined;

export type LineAudioFacts = {
  /** The line has a recorded clip (`audioUrl`). A scene recording (`media.audio`) is compiled into such a line. */
  hasClip: boolean;
  /** The line's clip failed or was unauthorized. Only meaningful with `hasClip`. */
  clipFailed?: boolean;
};

export type SceneAudioFacts = {
  /** The scene's video, if it has one. */
  video: { audio: VideoAudio } | undefined;
  /** One entry per displayed line, in order. */
  lines: readonly LineAudioFacts[];
  /** Whether browser speech may voice a line that has no clip. Supplied by the caller; this function decides nothing about it. */
  speechPermitted: boolean;
};

export type LineVoice = 'clip' | 'speech' | 'none';

export type SceneAudioPlan = {
  /** `foreground`: the video's own sound may play and owns the foreground. `none`: no video, or a silent one. */
  videoSound: 'none' | 'foreground';
  narration: 'allowed' | 'suppressed';
  /** One voice per displayed line, in the same order as `lines`. Never more than one. */
  perLine: LineVoice[];
};

/**
 * True only for exactly `{ trackMode: 'silent' }`. A `silent` class may carry no other key (`contains` and
 * `speechLanguage` are forbidden under `silent`), so anything else is treated as unclassified (requirements 2.5, 2.8).
 */
function isSilentVideo(audio: unknown): boolean {
  if (typeof audio !== 'object' || audio === null || Array.isArray(audio)) return false;
  const keys = Object.keys(audio);
  return keys.length === 1 && keys[0] === 'trackMode' && (audio as { trackMode: unknown }).trackMode === 'silent';
}

function lineVoice(line: LineAudioFacts, speechPermitted: boolean): LineVoice {
  if (line.hasClip) return line.clipFailed ? 'none' : 'clip';
  return speechPermitted ? 'speech' : 'none';
}

export function planSceneAudio(facts: SceneAudioFacts): SceneAudioPlan {
  const narrationAllowed = facts.video === undefined || isSilentVideo(facts.video.audio);
  return {
    videoSound: facts.video === undefined || narrationAllowed ? 'none' : 'foreground',
    narration: narrationAllowed ? 'allowed' : 'suppressed',
    perLine: facts.lines.map((line) => (narrationAllowed ? lineVoice(line, facts.speechPermitted) : 'none')),
  };
}
