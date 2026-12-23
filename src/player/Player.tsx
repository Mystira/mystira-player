import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref, type SyntheticEvent } from 'react';
import type { NarrationState } from '../voice/narrationMachine';
import { planSceneAudio, type SceneAudioPlan } from '../voice/audioPlan';
import { ForegroundArbiter, narrationControl, type ForegroundSource, type SourceControl } from '../voice/foregroundAudio';
import { checkStep, PICTURE_BOX_HOTSPOTS } from '../schema/step';
import { releaseMedia } from '../voice/releaseMedia';
import { EngineError, type Answer, type Engine, type StartSessionRequest, type Step } from '../engine/types';
import styles from './Player.module.css';
import { manorTheme, themeStyle, type PlayerTheme } from '../theme/tokens';
import { interactionMode } from './interactionMode';
import { practiceFeedback } from './feedbackLadder';
import type { Region } from '../schema/node';
import { layoutHotspots } from './hotspotLayout';
import { pictureBox } from './pictureBox';
import { SequenceView } from './SequenceView';
import { InspectView } from './InspectView';
import { PatternView } from './PatternView';
import { KeypadView } from './KeypadView';
import { CountView } from './CountView';
import { comparedLanguages, LanguageExplorer, type LanguagePair, type SecondLanguage } from './LanguageExplorer';
import { ReadalongText, wordsFromLineTimings } from './ReadalongText';
import { WordTools } from './WordTools';
import { SpeechVoice } from '../voice/SpeechVoice';
import { useNarration } from './useNarration';
import { NarrationControls } from './NarrationControls';
import { holdsHotspots, reconcileShots, resolveShot, type ShotState } from './shots';

/**
 * True when a deferred focus move may take focus: nothing in the page or in the Player holds it. Inside a shadow root,
 * `root.activeElement` is null while a Host control outside the Player is focused, so the page's own active element is
 * checked too. A Player nested in another shadow root sees that outer host as active and never moves focus (fails closed).
 */
function focusIsFree(root: ParentNode & DocumentOrShadowRoot): boolean {
  const page = root.ownerDocument ?? (root as Document);
  const active = page.activeElement;
  if (active && active !== page.body) {
    if (!(typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot) || active !== root.host) return false;
    return !root.activeElement;
  }
  return true;
}

/** What a Host can call on a mounted Player. */
export type PlateImageResolver = (request: {
  locator: string;
  sessionId: string;
  signal: AbortSignal;
}) => Promise<Blob | null>;

export type PlayerHandle = { pauseNarration: () => void };
/** The `mp-narration` detail. State only: no text, URL, timing, language or answer. */
export type NarrationEventDetail = { sessionId: string; nodeId: string; state: NarrationState };
type Props = {
  engine: Engine;
  resolvePlateImage?: PlateImageResolver;
  startRequest?: StartSessionRequest;
  resumeSessionId?: string;
  notesEnabled?: boolean;
  isDemoMode?: boolean;
  grownUpAuthorized?: boolean;
  onStep?: (step: Step) => void;
  onAnswer?: (sessionId: string, nodeId: string, answerKind: Answer['kind']) => void;
  onError?: (kind: EngineError['kind'], retryable: boolean) => void;
  /** Each host-facing narration state change (recorded clips only), for the Element's `mp-narration` event. */
  onNarration?: (detail: NarrationEventDetail) => void;
  /** Imperative handle for the Host. The Element and the React export (task 7.2) share it. */
  ref?: Ref<PlayerHandle>;
  theme?: PlayerTheme;
  inheritTheme?: boolean;
  muted?: boolean;
  initialGesture?: boolean;
  slotGuide?: boolean;
  immersive?: boolean;
  hotspotAsChoices?: (sceneId: string) => boolean;
  /** Demo plate answers whose picture boxes are withheld; keep them as visible semantic choices. */
  hotspotAsChoiceIds?: (sceneId: string) => readonly string[];
  locale?: 'en' | 'af';
  languagePair?: (sceneId: string, lineIndex: number, currentText: string, currentAudioUrl: string | undefined) => LanguagePair | undefined;
  /** Reviewed or explicitly provisional demo task text, keyed to the exact source task. Never supplies audio. */
  taskTranslation?: (sceneId: string, exactTaskText: string) => Partial<Record<TaskLanguage, string>> | undefined;
  /** Story-reviewed idle copy for an exact task; wrong-answer hints never feed this surface. */
  idleHint?: (sceneId: string, exactTaskText: string) => string | undefined;
  /**
   * The host's starting second language. An explicit value (including 'none') wins when the player starts;
   * when the host gives none, the child's choice from this browser session is restored, else none.
   */
  secondLanguage?: SecondLanguage;
};

type TaskLanguage = 'af' | 'de' | 'es-MX' | 'fr' | 'zu';
const taskLanguageNames: Record<TaskLanguage, string> = { af: 'Afrikaans', de: 'Deutsch', 'es-MX': 'Español', fr: 'Français', zu: 'isiZulu' };

const secondLanguageKey = 'mp:second-language';
const secondLanguages: SecondLanguage[] = ['none', 'en', 'af', 'de'];
function storedSecondLanguage(): SecondLanguage | undefined {
  try {
    const value = typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(secondLanguageKey);
    return secondLanguages.find((language) => language === value);
  } catch { return undefined; }
}

const slots = ['left', 'center', 'right'] as const;

/**
 * The scene's audio plan (Player audio spec, task 3.1). No approved field classifies a video's sound yet (open decision
 * O1, task 6.1), so every video is passed unclassified: it may carry speech, and the scene's lines are not narrated. Lines
 * with no clip are spoken, as before; whether an embedded Host offers speech is read-to-me-pilot 7.6 and is not decided here.
 */
/**
 * The lines the dialogue box shows and narration speaks: the Host-selected feedback for the try just made when the Step
 * carries it (staged scenes requirement 13.3), otherwise the scene's own lines. The Player never chooses feedback.
 */
type SpokenLine = { speakerId: string; text: string; audioUrl?: string; wordTimings?: { word: string; startMs: number; endMs: number }[] };
function spokenLines(node: Step['node']): SpokenLine[] {
  return node.feedback?.lines ?? node.lines;
}
/**
 * Whether the node's task clip would start the automatic sequence (Player audio O16, decided 3 December 2026): a recorded
 * task clip, outside Host-selected feedback. `playLines` starts that clip first, exactly as it does before a scene's lines.
 * A scene `media.audio` clip is never a task clip; the Step carries none (staged-scenes 13.13).
 */
function hasOwnTaskClip(node: Step['node']): boolean {
  return !!node.task?.audioUrl && !node.feedback;
}
function sceneAudioPlan(node: Step['node']): SceneAudioPlan {
  return planSceneAudio({
    video: node.media.video ? { audio: undefined } : undefined,
    lines: spokenLines(node).map((line) => ({ hasClip: !!line.audioUrl })),
    speechPermitted: true,
  });
}

/** How long an activated motion reveal waits for its artwork before it shows the clue without it. */
const MOTION_ART_WAIT_MS = 4000;

export function Player({ engine, startRequest, resumeSessionId, notesEnabled = false, isDemoMode = false, grownUpAuthorized = false, onStep, onAnswer, onError, onNarration, ref, theme = manorTheme, inheritTheme = false, muted = false, initialGesture = false, slotGuide = false, immersive = false, hotspotAsChoices, hotspotAsChoiceIds, locale = 'en', languagePair, taskTranslation, idleHint, secondLanguage, resolvePlateImage }: Props) {
  const afrikaans = locale === 'af';
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;
  const onAnswerRef = useRef(onAnswer);
  onAnswerRef.current = onAnswer;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const [step, setStep] = useState<Step>();
  const [error, setError] = useState<string>();
  // A Step the Player cannot show (staged scenes requirements 1.5 and 3.2): never rendered, never answered, Host told.
  const [unsupported, setUnsupported] = useState<{ sceneId: string | undefined }>();
  const [busy, setBusy] = useState(false);
  const [narration, setNarration] = useState<boolean>();
  const [taskLanguage, setTaskLanguage] = useState<TaskLanguage | 'none'>('none');
  const [idleHintVisible, setIdleHintVisible] = useState(false);
  const [idleEpoch, setIdleEpoch] = useState(0);
  const remindedVisits = useRef(new Set<string>());
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  const markActivity = useCallback(() => { setIdleEpoch((epoch) => epoch + 1); setIdleHintVisible(false); }, []);
  useEffect(() => {
    const updateVisibility = () => { setPageVisible(document.visibilityState !== 'hidden'); setIdleEpoch((epoch) => epoch + 1); setIdleHintVisible(false); };
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);
  const [hasGesture, setHasGesture] = useState(initialGesture);
  // The same gate as automatic narration (pilot 8.1), read synchronously by media events: a gesture has happened in the Player.
  const gesture = useRef(initialGesture);
  const markGesture = useCallback(() => { gesture.current = true; setHasGesture(true); }, []);
  // One foreground source at a time (Player audio spec, task 3.1): video, then a clip, then speech.
  const [foreground] = useState(() => new ForegroundArbiter());
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const [lineIndex, setLineIndex] = useState(0);
  const [second, setSecond] = useState<SecondLanguage>(() => secondLanguage ?? storedSecondLanguage() ?? 'none');
  const hostSecond = useRef(secondLanguage);
  useEffect(() => {
    // A later change from the host applies; the first render already used it (or the stored choice).
    if (hostSecond.current === secondLanguage) return;
    hostSecond.current = secondLanguage;
    if (secondLanguage !== undefined) setSecond(secondLanguage);
  }, [secondLanguage]);
  const chooseSecond = useCallback((value: SecondLanguage) => {
    setSecond(value);
    try { sessionStorage.setItem(secondLanguageKey, value); } catch { /* storage unavailable: keep the choice in memory */ }
  }, []);
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width:700px)').matches);
  // The stage's inner size, so tap targets can be placed at full size around their authored centres.
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>();
  const stageObserver = useRef<ResizeObserver | undefined>(undefined);
  const stageElement = useRef<HTMLDivElement | null>(null);
  const attachStage = useCallback((element: HTMLDivElement | null) => {
    stageObserver.current?.disconnect();
    stageObserver.current = undefined;
    stageElement.current = element;
    if (!element) return;
    const measure = () => setStageSize((size) => size?.width === element.clientWidth && size.height === element.clientHeight ? size : { width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver !== 'function') return;
    stageObserver.current = new ResizeObserver(measure);
    stageObserver.current.observe(element);
  }, []);
  const [reaction, setReaction] = useState<string>();
  const [selected, setSelected] = useState<Answer>();
  const [wrongTries, setWrongTries] = useState(0);
  const [feedback, setFeedback] = useState<string>();
  // Wrong-answer feedback for a choice or a tap, shown under the picture in the scene's answer live region.
  const [answerFeedback, setAnswerFeedback] = useState<string>();
  // A safety net: if new answer feedback is entirely off screen, scroll the least needed to show it. Does nothing when it is visible.
  const showFeedback = useCallback((element: HTMLElement | null) => {
    if (!element || typeof element.scrollIntoView !== 'function' || typeof window === 'undefined') return;
    const box = element.getBoundingClientRect();
    if (box.bottom <= 0 || box.top >= window.innerHeight) element.scrollIntoView({ block: 'nearest' });
    // Feedback can push the selected list option below the fold in portrait as well as landscape.
    // Scroll only as far as needed, while keeping the whole feedback line on screen.
    const target = document.activeElement;
    if (target instanceof HTMLElement && target.isConnected && target.closest('[data-answer-group]')) {
      const below = target.getBoundingClientRect().bottom - window.innerHeight;
      const roomAboveFeedback = Math.max(0, element.getBoundingClientRect().top - 8);
      if (below > 0 && roomAboveFeedback > 0) window.scrollBy(0, Math.min(below + 8, roomAboveFeedback));
    }
  }, []);
  const [reveal, setReveal] = useState(false);
  const [sequenceRevealId, setSequenceRevealId] = useState<string>();
  const [inspectRevealIds, setInspectRevealIds] = useState<string[]>([]);
  const [wrongMotion, setWrongMotion] = useState(false);
  const [held, setHeld] = useState<{ answer: Answer; image?: { imageUrl: string; alt: string }; line: { text: string; audioUrl?: string }; spot?: { region: Region; text: string; imageUrl?: string; alt?: string } }>();
  const [heldReady, setHeldReady] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  // The loaded stage picture's own pixel size, keyed by its URL, so tap targets can follow the letterboxed picture.
  const [plate, setPlate] = useState<{ src: string; visit: string; width: number; height: number }>();
  // The scene video failed to load or play: it is replaced by the scene picture and a notice, and never tried again.
  const [videoFailed, setVideoFailed] = useState(false);
  // The reveal line's clip was blocked (NotAllowedError): Play tries it again, once per activation.
  const [heldBlocked, setHeldBlocked] = useState(false);
  const heldPlay = useRef<(() => void) | undefined>(undefined);
  const [keyImageFailed, setKeyImageFailed] = useState(false);
  // Staged shots (shots.ts): the current picture of a node with `media.shots`, the pictures and layers that failed to load
  // in this visit, and the text the cut announcer reads.
  const [shotState, setShotState] = useState<ShotState>();
  const [failedShots, setFailedShots] = useState<ReadonlySet<string>>(() => new Set());
  const [shotAnnouncement, setShotAnnouncement] = useState('');
  const markShotFailed = useCallback((key: string) => setFailedShots((current) => (current.has(key) ? current : new Set(current).add(key))), []);
  const audio = useRef<HTMLAudioElement | undefined>(undefined);
  const guideClip = useRef<{ clip: HTMLAudioElement; settle: () => void } | undefined>(undefined);
  // Line narration: recorded clip, else speech. Competing surfaces (instruction guide, held reveal line) use `audio`.
  const narratedStep = useRef<Step | undefined>(undefined);
  const onNarrationRef = useRef(onNarration);
  onNarrationRef.current = onNarration;
  // The detail names the step the line was started for, so a stop caused by the next step still reports the one that was narrated.
  const narrator = useNarration({ onNarrationState: (state) => {
    const narrated = narratedStep.current;
    if (narrated) onNarrationRef.current?.({ sessionId: narrated.sessionId, nodeId: narrated.node.id, state });
  } });
  // The task guide clip plays through udio, outside the narration layer, so it is not resumable. pauseNarration stops it and
  // cancels the line it would have started; the child restarts with Replay line or Play.
  const pauseGuide = useCallback(() => {
    const guide = guideClip.current;
    if (!guide) return;
    guideClip.current = undefined;
    guide.settle();
    releaseMedia(guide.clip);
    if (audio.current === guide.clip) audio.current = undefined;
  }, []);
  const pauseNarration = narrator.pauseNarration;
  const { playLine, stop: stopNarration, subscribe: subscribeNarration, getSnapshot: narrationSnapshot, resume: resumeLine, retry: retryLine, seek: seekLine } = narrator;
  /** Asks for the foreground. Returns the grant only when the source may start now; a grant paused by a callback before it returned is given back. */
  const claim = useCallback((source: ForegroundSource, control: SourceControl): number | undefined => {
    const outcome = foreground.request(source, control);
    if (!outcome.granted) return undefined;
    if (outcome.paused) { foreground.release(outcome.grant); return undefined; }
    return outcome.grant;
  }, [foreground]);
  // The narrated line's grant and the line it was granted for. The arbiter pauses or stops the narrator through these controls.
  const narrationGrant = useRef<{ grant: number; key: string } | undefined>(undefined);
  const lineControl = useRef<SourceControl>(narrationControl({ pauseNarration, stop: stopNarration }));
  const claimNarration = useCallback((key: string, source: 'clip' | 'speech'): boolean => {
    const grant = claim(source, lineControl.current);
    if (grant === undefined) return false;
    narrationGrant.current = { grant, key };
    return true;
  }, [claim]);
  // Keeps the arbiter in step with the narrator. A paused or blocked clip still holds the foreground (Resume or Play
  // continues it); an ended, failed or stopped line, or another line, gives it up.
  useEffect(() => subscribeNarration(() => {
    const held = narrationGrant.current;
    if (!held) return;
    const now = narrationSnapshot();
    if (now.key !== held.key || now.status === 'idle' || now.status === 'ended' || now.status === 'failed') {
      narrationGrant.current = undefined;
      foreground.release(held.grant);
    } else if (now.status === 'paused' || now.status === 'blocked') foreground.paused(held.grant);
  }), [subscribeNarration, narrationSnapshot, foreground]);
  /**
   * Resume, Play on a blocked clip and a word tap continue the narrated line. They go through the arbiter, which refuses
   * while muted or while a higher source holds the foreground; a line that has given up the foreground asks again.
   */
  const continueNarration = useCallback((): boolean => {
    const held = narrationGrant.current;
    const holder = foreground.getSnapshot().holder;
    if (held && holder?.grant === held.grant) return holder.status === 'playing' || foreground.resume(held.grant);
    const now = narrationSnapshot();
    return !!now.key && claimNarration(now.key, now.source === 'speech' ? 'speech' : 'clip');
  }, [foreground, narrationSnapshot, claimNarration]);
  const resumeNarration = useCallback(() => { if (continueNarration()) resumeLine(); }, [continueNarration, resumeLine]);
  const retryNarration = useCallback(() => { if (continueNarration()) retryLine(); }, [continueNarration, retryLine]);
  const seekNarration = useCallback((startMs: number) => { if (continueNarration()) seekLine(startMs); }, [continueNarration, seekLine]);
  const comparisonStop = useRef<(() => void) | undefined>(undefined);
  const registerComparisonStop = useCallback((stop: (() => void) | undefined) => { comparisonStop.current = stop; }, []);
  const wordToolsStop = useRef<(() => void) | undefined>(undefined);
  const registerWordToolsStop = useCallback((stop: (() => void) | undefined) => { wordToolsStop.current = stop; }, []);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(max-width:700px)');
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const video = useRef<HTMLVideoElement>(null);
  const lastVideo = useRef<HTMLVideoElement>(null);
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    const previous = video.current;
    video.current = element;
    if (element) lastVideo.current = element;
    // A video leaving the page (scene change, a reveal picture, unmount) releases its source so the download stops.
    // StrictMode detaches and re-attaches a new ref straight away, so the release waits a microtask and skips an element
    // that is attached again.
    if (!element && previous) queueMicrotask(() => { if (video.current !== previous) releaseMedia(previous); });
  }, []);
  const request = useRef<{ key: string; id: string; answer: Answer } | undefined>(undefined);
  const generation = useRef(0);
  const requestGeneration = useRef(0);
  const inFlight = useRef<AbortController | undefined>(undefined);
  const busyRef = useRef(false);
  const autoAdvanced = useRef<string | undefined>(undefined);
  // Narration on or off as the child sees it now, read when a clip ends: Replay works with narration off but never advances.
  const narrationOn = useRef(true);
  narrationOn.current = narration ?? (step?.ageGroupId === '1-2' || step?.ageGroupId === '3-5' || step?.ageGroupId === '6-9');
  const narrationStartedFor = useRef<string | undefined>(undefined);
  const reactionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rollContinue = useRef<HTMLButtonElement>(null);

  // Every Player-owned sound except the video: narration, the task clip, a held reveal, comparison replay and word tools.
  const stopPlayerAudio = useCallback(() => {
    generation.current += 1;
    // Releases the recorded clip, clears its clock (and so the highlight) and cancels browser speech, including a held reveal's.
    stopNarration();
    releaseMedia(audio.current);
    audio.current = undefined;
    guideClip.current = undefined;
    heldPlay.current = undefined;
    comparisonStop.current?.();
    wordToolsStop.current?.();
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
  }, [stopNarration]);

  const stopMedia = useCallback((pauseVideo = true) => {
    stopPlayerAudio();
    // The foreground is given up too. On a scene change (`pauseVideo` false) the holder can only be the old scene's video,
    // whose control pauses that element; the incoming video has not been played yet.
    foreground.stopAll();
    if (pauseVideo) (video.current ?? lastVideo.current)?.pause();
  }, [stopPlayerAudio, foreground]);

  // The video's sound as a foreground source. It starts only from the child playing it (the element has no autoplay).
  const videoGrant = useRef<number | undefined>(undefined);
  const onVideoPlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const element = event.currentTarget;
    // The gesture gate that narration uses (pilot 8.1) applies to video sound too (requirement 8.1), for every age group.
    if (!gesture.current) { element.pause(); return; }
    // While muted the picture may play. It has no sound and holds no foreground; unmuting pauses it (the mute effect below).
    if (mutedRef.current) return;
    const held = videoGrant.current;
    const holder = foreground.getSnapshot().holder;
    if (held !== undefined && holder?.grant === held) {
      if (holder.status === 'paused' && !foreground.resume(held)) element.pause();
      return;
    }
    // The video outranks every other source, so this stops narration or a clip and is refused only while muted.
    const grant = claim('video', { pause: () => element.pause(), stop: () => element.pause() });
    videoGrant.current = grant;
    if (grant === undefined) element.pause();
  }, [foreground, claim]);
  const onVideoPause = useCallback(() => { if (videoGrant.current !== undefined) foreground.paused(videoGrant.current); }, [foreground]);
  const onVideoEnded = useCallback(() => {
    if (videoGrant.current !== undefined) foreground.release(videoGrant.current);
    videoGrant.current = undefined;
  }, [foreground]);
  // A video that fails to load or play is ailed: it gives up the foreground, the scene picture and a notice take its
  // place, and Next, the choices and Skip stay usable. Nothing tries it again (requirement 8.4; no Retry while O10 is open).
  const onVideoError = useCallback(() => {
    onVideoEnded();
    setVideoFailed(true);
  }, [onVideoEnded]);

  // Host interruption of Player-owned audio outside the narration layer: comparison replay, word tools and a held reveal.
  // These are stopped, not resumable. A held reveal stays on screen and its Next becomes available, as with narration off.
  const heldRef = useRef(false);
  heldRef.current = !!held;
  const interruptOtherAudio = useCallback(() => {
    comparisonStop.current?.();
    wordToolsStop.current?.();
    if (!heldRef.current) return;
    generation.current += 1;
    releaseMedia(audio.current);
    audio.current = undefined;
    heldPlay.current = undefined;
    setHeldBlocked(false);
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    setHeldReady(true);
  }, []);
  useImperativeHandle(ref, () => ({ pauseNarration: () => { pauseGuide(); interruptOtherAudio(); pauseNarration(); } }), [pauseGuide, interruptOtherAudio, pauseNarration]);

  // A change of story language or second language stops narration and starts nothing (requirement 7.5). It leaves a
  // playing video, and its sound, as they are.
  const languageKey = `${locale}:${second}`;
  const lastLanguage = useRef(languageKey);
  useEffect(() => {
    if (lastLanguage.current === languageKey) return;
    lastLanguage.current = languageKey;
    stopPlayerAudio();
    if (heldRef.current) setHeldReady(true);
    if (foreground.getSnapshot().holder?.source !== 'video') foreground.stopAll();
  }, [languageKey, stopPlayerAudio, foreground]);

  const beginRequest = useCallback(() => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    return controller;
  }, []);

  // One Web Audio context for every interaction tone, created on the first tone (requirement 9.6). Tones play only from the
  // child's tap, so a suspended context is resumed from that gesture. Closed when the Player unmounts.
  const toneContext = useRef<AudioContext | undefined>(undefined);
  useEffect(() => () => { void toneContext.current?.close(); toneContext.current = undefined; }, []);
  const playReaction = useCallback((frequency = 520) => {
    if (muted) return;
    const AudioContextType = window.AudioContext;
    if (!AudioContextType) return;
    const context = toneContext.current ?? new AudioContextType();
    toneContext.current = context;
    if (context.state === 'suspended') void context.resume();
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = 'sine';
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0.025, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.12);
    tone.connect(gain).connect(context.destination);
    tone.start();
    tone.stop(context.currentTime + 0.12);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
  }, [muted]);

  useEffect(() => {
    // Mute pauses the video and stops every other source; while muted the arbiter refuses every request (requirements 7.7, 7.8).
    foreground.setMuted(muted);
    if (muted) { stopMedia(); return; }
    // Unmuting starts nothing (7.9). A video the child played while muted holds no foreground, so it is paused rather than
    // becoming audible; the next Play asks for the foreground.
    const element = video.current;
    const holder = foreground.getSnapshot().holder;
    if (element && !element.paused && !(holder?.source === 'video' && holder.status === 'playing' && holder.grant === videoGrant.current)) element.pause();
  }, [muted, stopMedia, foreground]);

  /**
   * Every Step from every Engine is checked before it is shown. A Step that needs a capability this Player lacks, or uses
   * a capability field without declaring it, is not rendered: the Player shows the unsupported state, submits nothing and
   * tells the Host, instead of letting the schema drop what it does not know.
   */
  const showUnsupported = useCallback((sceneId: string | undefined) => {
    stopMedia();
    setStep(undefined);
    setUnsupported({ sceneId });
    onErrorRef.current?.('unsupported', false);
  }, [stopMedia]);
  const acceptStep = useCallback((next: Step) => {
    const checked = checkStep(next);
    if (!checked.ok) { showUnsupported(checked.sceneId); return; }
    setUnsupported(undefined);
    setStep(checked.step);
    onStepRef.current?.(checked.step);
  }, [showUnsupported]);

  useEffect(() => {
    let active = true;
    requestGeneration.current += 1;
    stopMedia();
    setStep(undefined);
    setUnsupported(undefined);
    setError(undefined);
    setBusy(true);
    busyRef.current = true;
    request.current = undefined;
    const controller = beginRequest();
    const pending = resumeSessionId ? engine.resumeSession(resumeSessionId, { signal: controller.signal })
      : startRequest ? engine.startSession(startRequest, { signal: controller.signal })
        : Promise.reject(new EngineError('notFound', 'A start request or session ID is required.'));
    pending.then((next) => {
      if (active) acceptStep(next);
    }).catch((cause: unknown) => {
      if (active && cause instanceof EngineError && cause.kind === 'unsupported') { showUnsupported(undefined); return; }
      if (active) { setError(cause instanceof Error ? cause.message : 'Could not start the story.'); onErrorRef.current?.(cause instanceof EngineError ? cause.kind : 'server', cause instanceof EngineError && cause.kind === 'network'); }
    }).finally(() => { if (inFlight.current === controller) inFlight.current = undefined; if (active) { setBusy(false); busyRef.current = false; } });
    return () => { active = false; requestGeneration.current += 1; inFlight.current?.abort(); controller.abort(); stopMedia(); };
  }, [engine, startRequest, resumeSessionId, stopMedia, beginRequest, acceptStep, showUnsupported]);

  useEffect(() => {
    // The keyed stage has already mounted the incoming video; scene reset must not pause it.
    stopMedia(false);
    setLineIndex(0);
    setReaction(undefined);
    setSelected(undefined);
    setWrongTries(0);
    setFeedback(undefined);
    setAnswerFeedback(undefined);
    setReveal(false);
    setSequenceRevealId(undefined);
    setInspectRevealIds([]);
    setWrongMotion(false);
    setTaskLanguage('none');
    setIdleHintVisible(false);
    setHeld(undefined);
    setHeldReady(false);
    setHeldBlocked(false);
    heldPlay.current = undefined;
    setVideoFailed(false);
    setImageFailed(false);
    setKeyImageFailed(false);
    setFailedShots(new Set());
    focusAfterCut.current = false;
    focusDeferred.current = false;
    heldListFocus.current = undefined;
    autoAdvanced.current = undefined;
  }, [step?.node.id, step?.version, stopMedia]);

  // Staged shots. Every hook here sits above the early returns and reads `step?.node`. The current shot is worked out
  // while rendering (shots.ts); a node without shots gives `undefined` and renders as it always has.
  // JSON-encoded, so no session, node or version text can make two different visits look alike.
  const visit = step ? JSON.stringify([step.sessionId, step.node.id, step.version]) : '';
  const motionInteraction = step?.node.interaction;
  const motion = motionInteraction?.type === 'hotspots' && motionInteraction.local
    ? motionInteraction.spots.find(spot => spot.id === motionInteraction.local?.correctId)?.reveal?.motion : undefined;
  const motionHeld = !!motion && !!held?.spot;
  // The cut-out mounts only once the picture is measured, so its own load means both are on screen.
  const [motionArt, setMotionArt] = useState<{ visit: string; state: 'ready' | 'failed' }>();
  const motionArtState = imageFailed ? 'failed' : motionArt?.visit === visit ? motionArt.state : 'loading';
  // Once the clue is out the reveal is over: artwork that loads later appears in its final place, `still`, without moving.
  const [motionDone, setMotionDone] = useState<{ visit: string; still: boolean }>();
  const motionResult = motionHeld && motionDone?.visit === visit ? motionDone : undefined;
  const motionFinished = !!motionResult;
  const motionStill = !!motionResult?.still;
  const moved = motionHeld && (motionArtState === 'ready' || motionStill);
  const waitForMotion = motionHeld && !motionFinished;
  useEffect(() => {
    if (!motionHeld || !motion) { setMotionDone(undefined); return; }
    if (motionFinished) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const complete = () => setMotionDone({ visit, still: motionArtState !== 'ready' });
    const change = () => { if (preference.matches) complete(); };
    // Artwork that failed, or never arrives, must not keep the clue from the child.
    if (preference.matches || motionArtState === 'failed') { complete(); return; }
    const timer = window.setTimeout(complete, motionArtState === 'ready' ? motion.durationMs : MOTION_ART_WAIT_MS);
    preference.addEventListener('change', change);
    return () => { clearTimeout(timer); preference.removeEventListener('change', change); };
  }, [motion, motionHeld, motionArtState, motionFinished, visit]);
  const guardedLocator = resolvePlateImage && step?.presentation?.requires.includes(PICTURE_BOX_HOTSPOTS)
    ? step.node.media.imageUrl : undefined;
  const guardedSession = guardedLocator ? step?.sessionId : undefined;
  const [resolvedPlate, setResolvedPlate] = useState<{
    resolver: PlateImageResolver; visit: string; locator: string; src?: string;
  }>();
  useEffect(() => {
    if (!resolvePlateImage || !guardedLocator || !guardedSession) return;
    const abort = new AbortController();
    let src: string | undefined;
    const key = { resolver: resolvePlateImage, visit, locator: guardedLocator };
    void Promise.resolve().then(() => abort.signal.aborted ? null : resolvePlateImage({
      locator: guardedLocator, sessionId: guardedSession, signal: abort.signal,
    })).then((image) => {
      if (abort.signal.aborted) return;
      if (image instanceof Blob && (image.type === 'image/png' || image.type === 'image/jpeg')
        && image.size > 0 && image.size <= 8 * 1024 * 1024) src = URL.createObjectURL(image);
      setResolvedPlate({ ...key, src });
    }).catch(() => { if (!abort.signal.aborted) setResolvedPlate(key); });
    return () => {
      abort.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [resolvePlateImage, guardedLocator, guardedSession, visit]);
  const currentResolvedPlate = resolvedPlate && resolvedPlate.visit === visit && resolvedPlate.locator === guardedLocator
    && resolvedPlate.resolver === resolvePlateImage ? resolvedPlate : undefined;
  const stagedShots = step?.node.media.shots;
  const nextShotState = reconcileShots(shotState, { shots: stagedShots, sessionId: step?.sessionId ?? '', nodeId: step?.node.id ?? '', version: step?.version ?? '', hasFeedback: step?.node.feedback !== undefined, lineIndex });
  if (nextShotState !== shotState) setShotState(nextShotState);
  const shotIndex = nextShotState?.index ?? 0;
  const lastShot = stagedShots ? stagedShots.length - 1 : 0;
  const staged0 = step && stagedShots?.[shotIndex] ? resolveShot(step.node, stagedShots[shotIndex]) : undefined;
  const pictureReplaced = !!step && !!staged0 && failedShots.has(JSON.stringify(['picture', step.node.id, step.version, staged0.id]));
  const hotspotsHold = holdsHotspots({ staged: staged0, interactionType: step?.node.interaction.type, pictureReplaced, plateSrc: plate?.src });
  const shotCause = nextShotState?.cause;
  const stagedRef = useRef(false);
  const shotIndexRef = useRef(0);
  const lastRef = useRef(0);
  const tapLayerPendingRef = useRef(false);
  const focusAfterCut = useRef(false);
  const focusDeferred = useRef(false);
  // The spot the child focused in the placeholder list while the tap layer waited for the picture.
  const heldListFocus = useRef<string | undefined>(undefined);
  const pictureChoiceFocus = useRef<{ visit: string; id: string } | undefined>(undefined);
  const cutRef = useRef({ visit: '', index: 0 });
  // Re-arms the line-bound cuts once the new visit's line index has been reset (the reset effect above runs first).
  useEffect(() => { setShotState((current) => (current && !current.armed ? { ...current, armed: true } : current)); }, [visit]);
  // A real cut (not a landing) clears local feedback and announces the picture. Always records where the visit is.
  useEffect(() => {
    const previous = cutRef.current;
    cutRef.current = { visit, index: shotIndex };
    if (!stagedShots || previous.visit !== visit) { setShotAnnouncement(''); return; }
    if (shotIndex > previous.index && shotCause === 'cut') {
      if (reactionTimer.current) clearTimeout(reactionTimer.current);
      setReaction(undefined);
      setFeedback(undefined);
      setAnswerFeedback(undefined);
      const alt = stagedShots[shotIndex]?.alt ?? '';
      setShotAnnouncement(afrikaans ? `Prent ${shotIndex + 1} van ${stagedShots.length}: ${alt}` : `Picture ${shotIndex + 1} of ${stagedShots.length}: ${alt}`);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit, shotIndex]);
  useEffect(() => {
    stagedRef.current = !!stagedShots;
    shotIndexRef.current = shotIndex;
    lastRef.current = lastShot;
    tapLayerPendingRef.current = hotspotsHold && !narrow && !(step && hotspotAsChoices?.(step.node.id));
  });
  // After "Next picture" reaches the last shot the button is gone, so focus moves into the interaction. On wide screens it
  // waits for the tap layer to replace the placeholder list, and then only if the child has not focused something else.
  useEffect(() => {
    const root = stageElement.current?.getRootNode() as (ParentNode & DocumentOrShadowRoot) | undefined;
    // The list the child was in has been replaced by the tap layer: focus follows to the same spot's tap target.
    if (heldListFocus.current && !tapLayerPendingRef.current) {
      const id = heldListFocus.current;
      heldListFocus.current = undefined;
      if (root && focusIsFree(root)) [...(stageElement.current?.closest('section') ?? root).querySelectorAll<HTMLElement>('[data-tap-layer] [data-spot]')].find((element) => element.getAttribute('data-spot') === id)?.focus();
    }
    if (!focusAfterCut.current) return;
    if (tapLayerPendingRef.current) { focusDeferred.current = true; return; }
    const deferred = focusDeferred.current;
    focusAfterCut.current = false;
    focusDeferred.current = false;
    if (!root) return;
    if (deferred && !focusIsFree(root)) return;
    // Search only this Player: two Players in one document share `root`. `root` still decides whether focus is free.
    const own = stageElement.current?.closest('section') ?? root;
    const target = ['[data-tap-layer] button', '[data-answer-group] button:not(:disabled)', '[data-answer-next]:not(:disabled)', '[data-answer-group]']
      .map((selector) => own.querySelector<HTMLElement>(selector)).find((element) => element);
    target?.focus();
  });

  useEffect(() => {
    const prior = pictureChoiceFocus.current;
    if (!prior || prior.visit !== visit) return;
    const root = stageElement.current?.getRootNode() as (ParentNode & DocumentOrShadowRoot) | undefined;
    const own = stageElement.current?.closest('section');
    if (!root || !own || !focusIsFree(root)) return;
    // If resizing or loading replaced a named button, retain that choice, not its old screen position.
    [...own.querySelectorAll<HTMLButtonElement>('button[data-spot]:not(:disabled)')]
      .find((button) => button.getAttribute('data-spot') === prior.id)?.focus();
  }, [visit, stageSize, plate, imageFailed, narrow]);

  useEffect(() => {
    if (step?.node.interaction.type === 'roll' && step.node.interaction.state === 'resolved') rollContinue.current?.focus();
  }, [step]);

  const answer = useCallback(async (value: Answer, submittedWrongTries?: number) => {
    // Answers only on the last shot of a staged node; Back is allowed on any shot.
    if (stagedRef.current && shotIndexRef.current < lastRef.current && value.kind !== 'back') return;
    if (!step || busyRef.current) return;
    stopMedia();
    const token = requestGeneration.current;
    busyRef.current = true;
    setBusy(true);
    setError(undefined);
    const key = `${step.sessionId}:${step.node.id}:${step.version}`;
    if (request.current?.key !== key || JSON.stringify(request.current.answer) !== JSON.stringify(value)) {
      request.current = { key, id: crypto.randomUUID(), answer: value };
    }
    const controller = beginRequest();
    try {
      onAnswerRef.current?.(step.sessionId, step.node.id, value.kind);
      const next = await engine.respond(step.sessionId, {
        answerRequestId: request.current.id, version: step.version, nodeId: step.node.id,
        answer: value, playerId: step.activePlayerId,
        ...(submittedWrongTries === undefined ? {} : { wrongTries: submittedWrongTries }),
      }, { signal: controller.signal });
      if (token !== requestGeneration.current) return;
      acceptStep(next);
    } catch (cause) {
      if (token !== requestGeneration.current) return;
      if (cause instanceof EngineError && cause.kind === 'unsupported') showUnsupported(step.node.id);
      else if (cause instanceof EngineError && cause.kind === 'conflict' && cause.currentStep) {
        acceptStep(cause.currentStep);
      } else { setError(cause instanceof Error ? cause.message : 'Could not change scenes.'); onErrorRef.current?.(cause instanceof EngineError ? cause.kind : 'server', cause instanceof EngineError && cause.kind === 'network'); }
    } finally { if (inFlight.current === controller) inFlight.current = undefined; if (token === requestGeneration.current) { busyRef.current = false; setBusy(false); } }
  }, [engine, step, stopMedia, beginRequest, acceptStep, showUnsupported]);

  const playAgain = useCallback(async () => {
    if (busyRef.current || !startRequest) return;
    requestGeneration.current += 1;
    stopMedia();
    const token = requestGeneration.current;
    busyRef.current = true;
    setBusy(true);
    setError(undefined);
    request.current = undefined;
    const controller = beginRequest();
    try {
      const next = await engine.startSession(startRequest, { signal: controller.signal });
      if (token !== requestGeneration.current) return;
      acceptStep(next);
    } catch (cause) {
      // An Engine that reports the new session's first Step as unsupported gets the same state as a rejected Step.
      if (token === requestGeneration.current && cause instanceof EngineError && cause.kind === 'unsupported') { showUnsupported(undefined); return; }
      if (token === requestGeneration.current) { setError(cause instanceof Error ? cause.message : 'Could not restart the story.'); onErrorRef.current?.(cause instanceof EngineError ? cause.kind : 'server', cause instanceof EngineError && cause.kind === 'network'); }
    } finally { if (inFlight.current === controller) inFlight.current = undefined; if (token === requestGeneration.current) { busyRef.current = false; setBusy(false); } }
  }, [engine, startRequest, stopMedia, beginRequest, acceptStep, showUnsupported]);

  const playLines = useCallback((from: number) => {
    if (!step || muted) return;
    const plan = sceneAudioPlan(step.node);
    // An unclassified video may carry speech, so the scene's lines are not narrated over it (requirement 3.6).
    if (plan.narration === 'suppressed') return;
    narrationStartedFor.current = `${step.sessionId}:${step.node.id}:${step.version}`;
    stopMedia();
    const token = generation.current;
    const lines = spokenLines(step.node);
    const advanceLine = (index: number, source: 'recorded' | 'speech') => {
      if (token !== generation.current) return;
      if (index + 1 < lines.length) { setLineIndex(index + 1); play(index + 1); }
      // The only auto-advance decision: a recorded clip ended on the last line while narration is on. Speech completion never submits an Answer.
      else if (source === 'recorded' && narrationOn.current && step.node.type === 'scene' && step.node.autoAdvance && step.node.interaction.type === 'continue' && autoAdvanced.current !== `${step.node.id}:${step.version}`) {
        autoAdvanced.current = `${step.node.id}:${step.version}`;
        void answer({ kind: 'continue' });
      }
    };
    const play = (index: number) => {
      const line = lines[index];
      if (!line || token !== generation.current) return;
      setLineIndex(index);
      const key = `${step.sessionId}:${step.version}:${step.node.id}:${index}`;
      // One voice for the line: it asks for the foreground first. Refused (muted, or a higher source holds it), the
      // line stays as text and nothing else starts in its place.
      const voice = plan.perLine[index];
      if (voice === undefined || voice === 'none' || !claimNarration(key, voice)) return;
      narratedStep.current = step;
      const speaker = step.node.speakers.find((item) => item.id === line.speakerId);
      // NarrationPlayer plays the clip, or speaks the line when it has none. A failed or blocked clip stays silent.
      playLine({
        key,
        text: line.text, audioUrl: line.audioUrl, locale, voice: speaker?.voice,
        onEnded: (source) => advanceLine(index, source),
      });
    };
    if (from === 0 && step.node.task?.audioUrl && !step.node.feedback) {
      const guide = new Audio(step.node.task.audioUrl);
      audio.current = guide;
      let guideSettled = false;
      guideClip.current = { clip: guide, settle: () => { guideSettled = true; } };
      // The task clip is a clip source. It cannot be resumed, so a pause from the arbiter stops it as pauseNarration does.
      let guideGrant: number | undefined;
      const endGuide = () => { pauseGuide(); if (guideGrant !== undefined) foreground.release(guideGrant); };
      guideGrant = claim('clip', { pause: endGuide, stop: endGuide });
      if (guideGrant === undefined) { guideClip.current = undefined; audio.current = undefined; return; }
      const startLines = () => {
        if (guideSettled) return;
        guideSettled = true;
        guideClip.current = undefined;
        if (guideGrant !== undefined) foreground.release(guideGrant);
        play(0);
      };
      guide.onended = startLines;
      guide.onerror = startLines;
      void guide.play().catch(startLines);
    } else play(from);
  }, [answer, step, stopMedia, muted, locale, playLine, claim, claimNarration, foreground, pauseGuide]);

  const playInstruction = useCallback(() => {
    if (!step?.node.task?.audioUrl || muted) return;
    // The child's Replay stops everything first, a playing video included, as before; then the clip asks for the foreground.
    stopMedia();
    const guide = new Audio(step.node.task.audioUrl);
    audio.current = guide;
    guideClip.current = { clip: guide, settle: () => {} };
    let grant: number | undefined;
    const end = () => { pauseGuide(); if (grant !== undefined) foreground.release(grant); };
    grant = claim('clip', { pause: end, stop: end });
    if (grant === undefined) { guideClip.current = undefined; audio.current = undefined; return; }
    const done = () => { if (guideClip.current?.clip === guide) guideClip.current = undefined; if (grant !== undefined) foreground.release(grant); };
    guide.onended = done;
    guide.onerror = done;
    void guide.play().catch(done);
  }, [step, muted, stopMedia, claim, foreground, pauseGuide]);

  // A quiet, visit-scoped reminder. Only a Host-approved authored hint can be shown; task audio is replayed at most once.
  // Interaction, a hidden tab, a new Step and unmount all cancel pending reminders.
  useEffect(() => {
    if (!step || busy || held || selected || wrongTries > 0 || !pageVisible || !step.node.task?.text || step.node.feedback || step.node.media.video) return;
    const visitKey = JSON.stringify([step.sessionId, step.node.id, step.version]);
    const approvedHint = idleHint?.(step.node.id, step.node.task.text)?.trim();
    const hintTimer = approvedHint ? window.setTimeout(() => setIdleHintVisible(true), 12_000) : undefined;
    const narrationOn = narration ?? (step.ageGroupId === '1-2' || step.ageGroupId === '3-5' || step.ageGroupId === '6-9');
    let reminderTimer: number | undefined;
    if (step.node.task.audioUrl && narrationOn && !muted && hasGesture && !remindedVisits.current.has(visitKey)) {
      const tryReminder = () => {
        if (document.visibilityState === 'hidden' || busyRef.current || heldRef.current || remindedVisits.current.has(visitKey)) return;
        const status = narrationSnapshot().status;
        if (guideClip.current || foreground.getSnapshot().holder || status === 'playing' || status === 'speaking' || (video.current && !video.current.paused)) {
          // Keep waiting for active media to finish; an idle visit still deserves its one reminder.
          reminderTimer = window.setTimeout(tryReminder, 1_000);
          return;
        }
        remindedVisits.current.add(visitKey);
        playInstruction();
      };
      reminderTimer = window.setTimeout(tryReminder, 25_000);
    }
    return () => { if (hintTimer !== undefined) clearTimeout(hintTimer); if (reminderTimer !== undefined) clearTimeout(reminderTimer); };
  }, [step, busy, held, selected, wrongTries, pageVisible, idleEpoch, idleHint, narration, muted, hasGesture, foreground, narrationSnapshot, playInstruction]);

  const choose = useCallback((value: Extract<Answer, { kind: 'choice' | 'hotspot' }>) => {
    if (!step || busyRef.current || held) return;
    if (stagedRef.current && shotIndexRef.current < lastRef.current) return;
    const interaction = step.node.interaction;
    if (interaction.type !== 'choices' && interaction.type !== 'hotspots') return;
    stopMedia();
    const mode = interactionMode(step.node);
    if (mode === 'check') { setSelected(value); return; }
    if (mode === 'open' || !interaction.local) { void answer(value); return; }
    const id = value.kind === 'choice' ? value.choiceId : value.hotspotId;
    if (id !== interaction.local.correctId) {
      const count = wrongTries + 1;
      const result = practiceFeedback(interaction.local, id, count);
      setWrongTries(count);
      // The latest action's feedback replaces the other kind, so the child never sees two responses at once.
      setFeedback(undefined);
      setAnswerFeedback(afrikaans && result.message.text === 'Not yet. Try again.' ? 'Nog nie. Probeer weer.' : result.message.text);
      setReveal(result.revealTarget);
      setWrongMotion(true);
      playReaction(220);
      window.setTimeout(() => setWrongMotion(false), 350);
      return;
    }
    setFeedback(undefined);
    setAnswerFeedback(undefined);
    if (interaction.type === 'hotspots') {
      const spot = interaction.spots.find((item) => item.id === id);
      if (spot?.reveal) {
        setHeld({ answer: value, line: { text: spot.reveal.text }, spot: { region: spot.region, ...spot.reveal } });
        setHeldReady(true);
        return;
      }
    }
    const outcome = interaction.type === 'choices' ? interaction.local.outcomes?.[id] : undefined;
    if (outcome && 'onCorrect' in outcome) {
      const presentation = outcome.onCorrect;
      setImageFailed(false);
      setHeld({ answer: value, ...presentation });
      const narrate = narration ?? (step.ageGroupId === '1-2' || step.ageGroupId === '3-5' || step.ageGroupId === '6-9');
      // The reveal line is not narrated over a video that stays on screen: unclassified, it may carry speech. A reveal
      // picture replaces the video, which then leaves the page.
      const overVideo = !!step.node.media.video && !presentation.image && sceneAudioPlan(step.node).narration === 'suppressed';
      if (muted || !narrate || overVideo) { setHeldReady(true); return; }
      const token = generation.current;
      let grant: number | undefined;
      // The line ended or failed: Next is available, and a Play offered for an earlier block no longer applies.
      const finish = () => {
        if (token === generation.current) {
          setHeldReady(true);
          heldPlay.current = undefined;
          setHeldBlocked(false);
        }
        if (grant !== undefined) foreground.release(grant);
      };
      let sound: HTMLAudioElement | undefined;
      let spoken: SpeechVoice | undefined;
      // Paused or stopped by the arbiter: the line goes silent and Next becomes available, as with narration off.
      const silence = () => {
        generation.current += 1;
        releaseMedia(sound);
        spoken?.stop();
        heldPlay.current = undefined;
        setHeldBlocked(false);
        setHeldReady(true);
        if (grant !== undefined) foreground.release(grant);
      };
      grant = claim(presentation.line.audioUrl ? 'clip' : 'speech', { pause: silence, stop: silence });
      if (grant === undefined) { setHeldReady(true); return; }
      if (presentation.line.audioUrl) {
        const clip = new Audio(presentation.line.audioUrl);
        sound = clip;
        audio.current = clip;
        clip.onended = finish;
        // A failed clip leaves the line silent with its text: nothing speaks it instead and nothing retries (requirement 3.5, pilot 8.3).
        clip.onerror = finish;
        const start = () => {
          void clip.play().catch((reason: unknown) => {
            if (token !== generation.current) return;
            if (!(reason instanceof DOMException && reason.name === 'NotAllowedError')) { finish(); return; }
            // Blocked is not failed (pilot 8.4): the text and Next stay usable, and Play tries again only when the child presses it.
            if (grant !== undefined) foreground.paused(grant);
            heldPlay.current = () => {
              if (token !== generation.current || grant === undefined || !foreground.resume(grant)) return;
              setHeldBlocked(false);
              start();
            };
            setHeldBlocked(true);
            setHeldReady(true);
          });
        };
        start();
      } else {
        // A line with no clip is spoken. Unavailable or failing speech reports onError, so Next is never stuck.
        const voice = new SpeechVoice();
        spoken = voice;
        voice.load({ text: presentation.line.text, locale }, { onEnded: finish, onError: finish });
        void voice.play();
      }
      return;
    }
    void answer(value, wrongTries);
  }, [step, held, answer, wrongTries, narration, muted, stopMedia, playReaction, afrikaans, locale, claim, foreground]);

  const submitSequence = useCallback((itemIds: string[]) => {
    if (!step || step.node.interaction.type !== 'sequence' || busyRef.current) return;
    stopMedia();
    const value: Answer = { kind: 'sequence', itemIds };
    const mode = interactionMode(step.node);
    if (mode === 'check') { setSelected(value); setFeedback('Order selected. Confirm when ready.'); return; }
    const local = step.node.interaction.local;
    if (mode === 'practice' && local && itemIds.some((id, index) => id !== local.order[index])) {
      const count = wrongTries + 1;
      const result = practiceFeedback(local, '', count);
      setWrongTries(count);
      setFeedback(result.message.text);
      setReveal(result.revealTarget);
      setSequenceRevealId(result.revealTarget ? local.order.find((id, index) => itemIds[index] !== id) : undefined);
      setWrongMotion(true);
      playReaction(220);
      window.setTimeout(() => setWrongMotion(false), 350);
      return;
    }
    setFeedback(undefined);
    void answer(value, wrongTries);
  }, [step, answer, wrongTries, stopMedia, playReaction]);

  const submitInspect = useCallback((partIds: string[]) => {
    if (!step || step.node.interaction.type !== 'inspect' || busyRef.current) return;
    stopMedia();
    const value: Answer = { kind: 'inspect', partIds };
    const mode = interactionMode(step.node);
    if (mode === 'check') { setSelected(value); setFeedback('Marks selected. Confirm when ready.'); return; }
    const local = step.node.interaction.local;
    if (mode === 'practice' && local && (partIds.length !== local.flagged.length || local.flagged.some((id) => !partIds.includes(id)))) {
      const count = wrongTries + 1;
      const result = practiceFeedback(local, '', count);
      setWrongTries(count);
      setFeedback(result.message.text);
      const missing = local.flagged.filter((id) => !partIds.includes(id));
      setInspectRevealIds(result.revealTarget ? missing.length ? missing : partIds.filter((id) => !local.flagged.includes(id)) : []);
      setWrongMotion(true);
      playReaction(220);
      window.setTimeout(() => setWrongMotion(false), 350);
      return;
    }
    setFeedback(undefined);
    void answer(value, wrongTries);
  }, [step, answer, wrongTries, stopMedia, playReaction]);

  const submitPattern = useCallback((stepIds: string[]) => {
    if (!step || step.node.interaction.type !== 'pattern' || busyRef.current) return;
    stopMedia();
    const value: Answer = { kind: 'pattern', stepIds };
    const mode = interactionMode(step.node);
    if (mode === 'check') { setSelected(value); setFeedback('Pattern selected. Confirm when ready.'); return; }
    const local = step.node.interaction.local;
    if (mode === 'practice' && local && !stepIds.every((id, index) => id === local.order[index])) {
      const count = wrongTries + 1;
      setWrongTries(count);
      setFeedback(practiceFeedback(local, '', count).message.text);
      setWrongMotion(true);
      playReaction(220);
      window.setTimeout(() => setWrongMotion(false), 350);
      return;
    }
    setFeedback(undefined);
    void answer(value, wrongTries);
  }, [step, answer, wrongTries, stopMedia, playReaction]);

  const submitKeypad = useCallback((digits: string) => {
    if (!step || step.node.interaction.type !== 'keypad' || busyRef.current) return;
    stopMedia();
    const value: Answer = { kind: 'keypad', value: digits };
    const mode = interactionMode(step.node);
    if (mode === 'check') { setSelected(value); setFeedback('Code entered. Confirm when ready.'); return; }
    const local = step.node.interaction.local;
    if (mode === 'practice' && local && digits !== local.value) {
      const count = wrongTries + 1;
      setWrongTries(count);
      setFeedback(practiceFeedback(local, '', count).message.text);
      setWrongMotion(true);
      playReaction(220);
      window.setTimeout(() => setWrongMotion(false), 350);
      return;
    }
    setFeedback(undefined);
    void answer(value, wrongTries);
  }, [step, answer, wrongTries, stopMedia, playReaction]);

  const submitCount = useCallback((targetIds: string[]) => {
    if (!step || step.node.interaction.type !== 'count' || busyRef.current) return;
    stopMedia();
    const value: Answer = { kind: 'count', targetIds };
    const mode = interactionMode(step.node);
    if (mode === 'check') { setSelected(value); setFeedback('Items selected. Confirm when ready.'); return; }
    const local = step.node.interaction.local;
    if (mode === 'practice' && local && (targetIds.length !== local.found.length || local.found.some((id) => !targetIds.includes(id)))) {
      const count = wrongTries + 1;
      setWrongTries(count);
      setFeedback(practiceFeedback(local, '', count).message.text);
      setWrongMotion(true);
      playReaction(220);
      window.setTimeout(() => setWrongMotion(false), 350);
      return;
    }
    setFeedback(undefined);
    void answer(value, wrongTries);
  }, [step, answer, wrongTries, stopMedia, playReaction]);

  useEffect(() => {
    if (!step) return;
    const defaultOn = step.ageGroupId === '1-2' || step.ageGroupId === '3-5' || step.ageGroupId === '6-9';
    if (narration === undefined) setNarration(defaultOn);
    const key = `${step.sessionId}:${step.node.id}:${step.version}`;
    // The one gate for every automatic start (guide clip, recorded line, speech): a user gesture first, for every age group (pilot 8.1).
    // Replay, Play and Resume are gestures themselves. A Host with no gesture waits; the standalone Start button passes initialGesture.
    // A scene with lines starts them (after its task clip, if any). A `lines: []` scene starts only its own task clip, when it
    // has one (audio decision O16): nothing else plays, and a task with no clip stays silent text.
    const autoAudio = spokenLines(step.node).length > 0 || hasOwnTaskClip(step.node);
    if (!muted && sceneAudioPlan(step.node).narration === 'allowed' && (narration ?? defaultOn) && autoAudio && hasGesture && narrationStartedFor.current !== key) playLines(0);
  // Only start narration when a new step arrives; replay and toggle use explicit handlers.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.node.id, step?.version, hasGesture]);

  if (!step) return <section className={styles.player} aria-label="Story player" onPointerDownCapture={markGesture} onKeyDownCapture={markGesture}>{unsupported
    ? <div role="alert" data-unsupported-scene={unsupported.sceneId ?? ''}><h1>{afrikaans ? 'Hierdie deel kan nog nie hier wys nie' : 'This part cannot be shown here yet'}</h1><p>{afrikaans ? 'Die storie het nie verder gegaan nie. Vra ’n grootmens om te help.' : 'The story has not moved on. Ask a grown-up for help.'}</p></div>
    : error ? <p role="alert">{error}</p> : <p role="status">Loading story…</p>}</section>;
  const node = step.node;
  const inspectParts = node.interaction.type === 'inspect' ? node.interaction.document.parts : [];
  // The plain completion view. A story-end node with shots takes the staged path below instead, as the approved
  // design rules for end nodes: its shots show, and only "Play again" waits for the last shot.
  if (node.type === 'result' && node.id === 'story-end' && !node.media.shots) {
    return <section className={styles.player} aria-label={afrikaans ? 'Storie voltooi' : 'Story complete'} style={inheritTheme ? undefined : themeStyle(theme)} onPointerDownCapture={markGesture} onKeyDownCapture={markGesture}>
      <h1>{afrikaans ? 'Die einde van die eerste les' : node.title ?? 'The End'}</h1><p>{afrikaans ? 'Jy het die eerste les voltooi.' : 'You reached the end of this path.'}</p>
      {node.total > 0 && <p>{node.correctFirstTry} of {node.total} correct on the first try</p>}
      <div className={styles.actions}>
        {step.canGoBack && <button type="button" disabled={busy} onClick={() => void answer({ kind: 'back' })}>{afrikaans ? 'Terug' : 'Back'}</button>}
        {startRequest && <button type="button" disabled={busy} onClick={() => void playAgain()}>{afrikaans ? 'Speel weer' : 'Play again'}</button>}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </section>;
  }
  const minTarget = step.ageGroupId === '1-2' || step.ageGroupId === '3-5' ? 64 : step.ageGroupId === '6-9' ? 48 : 44;
  // Tap regions are fractions of the plate, so they are laid out and placed in the box where the picture is painted.
  // A plate of other proportions than the stage is letterboxed, and the stage box would misplace them (pictureBox.ts).
  const staged = staged0;
  const guardedReady = !guardedLocator || (!!currentResolvedPlate?.src && plate && plate.visit === visit
    && plate.src === currentResolvedPlate.src && plate.width > 0 && plate.height > 0 && !imageFailed);
  const answerable = guardedReady && (!staged || shotIndex === lastShot);
  const shownSrc = guardedLocator ? currentResolvedPlate?.src : staged ? held?.image?.imageUrl ?? (pictureReplaced ? node.media.imageUrl : staged.imageUrl) : held?.image?.imageUrl ?? node.media.imageUrl;
  const pictureFailed = imageFailed && (!staged || pictureReplaced || !!held?.image);
  const plateSize = !node.media.video && plate?.src === (guardedLocator || staged ? shownSrc : node.media.imageUrl) ? plate : undefined;
  const tapBox = stageSize ? pictureBox(stageSize, plateSize) : undefined;
  // Full-size targets around their authored centres. When they cannot all fit without overlapping, or the screen is
  // narrow, the scene uses the visible choice list. A stage with no measured size yet keeps the authored boxes.
  const semanticSpotIds = new Set(node.interaction.type === 'hotspots' ? hotspotAsChoiceIds?.(node.id) ?? [] : []);
  const pictureSpots = node.interaction.type === 'hotspots' ? node.interaction.spots.filter((spot) => !semanticSpotIds.has(spot.id)) : [];
  const placedSpots = node.interaction.type === 'hotspots' && !narrow && tapBox ? layoutHotspots(pictureSpots, tapBox, minTarget) : undefined;
  const exactPictureBox = step.presentation?.requires.includes(PICTURE_BOX_HOTSPOTS) === true;
  const unmeasuredExactPicture = exactPictureBox && (!plateSize || plateSize.visit !== visit
    || !(plateSize.width > 0 && plateSize.height > 0)
    || !stageSize || !(stageSize.width > 0 && stageSize.height > 0) || pictureFailed);
  const countPlaced = node.interaction.type === 'count' && !unmeasuredExactPicture && guardedReady && !narrow && !node.media.video && !pictureFailed && tapBox ? layoutHotspots(node.interaction.targets, tapBox, minTarget) : undefined;
  const countPictureArea = countPlaced && tapBox && stageSize ? { left: `${tapBox.left / stageSize.width * 100}%`, top: `${tapBox.top / stageSize.height * 100}%`, width: `${tapBox.width / stageSize.width * 100}%`, height: `${tapBox.height / stageSize.height * 100}%` } : undefined;
  // The tagged interaction must never use the full-stage fallback as its coordinate plane.
  const plateUnavailable = !node.media.video && (!shownSrc || pictureFailed);
  const hotspotList = unmeasuredExactPicture || narrow || plateUnavailable || (node.interaction.type === 'hotspots' && !!tapBox && tapBox.width > 0 && !placedSpots) || (!!staged && (hotspotsHold || pictureReplaced));
  const hotspotStyle = (spot: { id: string; region: Region }): CSSProperties => {
    const placed = placedSpots?.find((item) => item.id === spot.id);
    if (placed) return { left: `${placed.left * 100}%`, top: `${placed.top * 100}%`, width: `${placed.width * 100}%`, height: `${placed.height * 100}%`, ...(spot.region.shape === 'circle' ? { borderRadius: '50%' } : {}) };
    return spot.region.shape === 'rect'
      ? { left: `${spot.region.x * 100}%`, top: `${spot.region.y * 100}%`, width: `${spot.region.w * 100}%`, height: `${spot.region.h * 100}%` }
      : { left: `${(spot.region.x - spot.region.r) * 100}%`, top: `${(spot.region.y - spot.region.r) * 100}%`, width: `${spot.region.r * 200}%`, height: `${spot.region.r * 200}%`, borderRadius: '50%' };
  };
  const young = step.ageGroupId === '1-2' || step.ageGroupId === '3-5';
  const narrationEnabledNow = narration ?? (step.ageGroupId === '1-2' || step.ageGroupId === '3-5' || step.ageGroupId === '6-9');
  const lines = spokenLines(node);
  const currentLine = lines[lineIndex];
  // Narration, and everything that voices a line (comparison, word tools, the narration controls), follows the scene's plan.
  const narrationAllowed = sceneAudioPlan(node).narration === 'allowed';
  const comparison = narrationAllowed && currentLine && !node.feedback ? languagePair?.(node.id, lineIndex, currentLine.text, currentLine.audioUrl) : undefined;
  const narrationKey = `${step.sessionId}:${step.version}:${node.id}:${lineIndex}`;
  const readalongWords = (currentLine && comparison
    ? comparison.en.text === currentLine.text && comparison.en.audioUrl === currentLine.audioUrl ? comparison.en.words
      : comparison.af.text === currentLine.text && comparison.af.audioUrl === currentLine.audioUrl ? comparison.af.words : undefined
    : undefined)
    // Ordinary dialogue: Step word timings apply only to recorded audio, where the clock comes from the clip.
    ?? (currentLine?.audioUrl ? wordsFromLineTimings(currentLine.text, currentLine.wordTimings) : undefined);
  const reading = narrator.narration.key === narrationKey ? narrator.narration : undefined;
  const seekToWord = !muted && (narration ?? true) && reading?.seekable ? seekNarration : undefined;
  const shownSecond = second === locale ? 'none' : second;
  const comparedTo = comparison && shownSecond !== 'none' && comparedLanguages(comparison, locale, shownSecond) ? shownSecond : undefined;
  // Afrikaans sound/spelling follows the Afrikaans text: inside the panel when it is open, below the dialogue when
  // Afrikaans is the story language and nothing is being compared.
  const standaloneWordTools = locale === 'af' && !comparedTo && comparison?.soundSpelling?.length ? comparison.soundSpelling : undefined;
  const speaker = node.speakers.find((item) => item.id === currentLine?.speakerId);
  const promptSource = node.type === 'check' ? node.question : node.task;
  // Host feedback is shown in place of the prompt: hidden while its lines are spoken, back once they stop. After a right
  // answer only Next follows, so the prompt does not come back.
  const feedbackSpeaking = !!node.feedback && !!narrator.narration.key?.startsWith(`${step.sessionId}:${step.version}:${node.id}:`) && (narrator.narration.status === 'playing' || narrator.narration.status === 'speaking');
  const promptText = node.feedback?.outcome === 'correct' || feedbackSpeaking ? undefined : promptSource?.text;
  const promptAudio = node.type === 'check' ? undefined : node.task?.audioUrl;
  const promptSpeaker = promptSource?.speakerId ? node.speakers.find((item) => item.id === promptSource.speakerId) : undefined;
  const approvedHintText = node.task?.text ? idleHint?.(node.id, node.task.text)?.trim() : undefined;
  const taskTranslations = node.type !== 'check' && promptText ? taskTranslation?.(node.id, promptText) : undefined;
  const availableTaskLanguages = (Object.keys(taskLanguageNames) as TaskLanguage[]).filter((language) => language !== locale && !!taskTranslations?.[language]?.trim());
  const translatedTask = taskLanguage !== 'none' && availableTaskLanguages.includes(taskLanguage) ? taskTranslations?.[taskLanguage] : undefined;
  // The task prompt always sits below the stage, never over the picture (Yolandi, 2 December, screen-size rule 3).
  const prompt = promptText && <div className={styles.task}>
    <span className={styles.taskLead}>{afrikaans ? 'Jou beurt' : 'Your turn'}</span>
    <div className={styles.taskMain}><div><p className={styles.taskText}>{promptSpeaker && <strong>{promptSpeaker.name}: </strong>}<span aria-hidden={!!node.accessiblePrompt}>{promptText}</span>{node.accessiblePrompt && <span className={styles.visuallyHidden}>{node.accessiblePrompt}</span>}</p></div>{promptAudio && !muted && <button className={styles.taskReplay} type="button" onClick={playInstruction} aria-label={afrikaans ? 'Speel instruksie weer' : 'Replay instruction'}><span aria-hidden="true">↻</span><span>{afrikaans ? 'Speel instruksie weer' : 'Replay instruction'}</span></button>}</div>
    {idleHintVisible && approvedHintText && <p className={styles.idleHint} role="status"><strong>{afrikaans ? 'Wenk:' : 'Hint:'}</strong> {approvedHintText}</p>}
    {availableTaskLanguages.length > 0 && <div className={styles.taskLanguage}><label><span aria-hidden="true">🌐</span> {afrikaans ? 'Tweede taal' : 'Second language'} <select value={availableTaskLanguages.includes(taskLanguage as TaskLanguage) ? taskLanguage : 'none'} onChange={(event) => setTaskLanguage(event.target.value as TaskLanguage | 'none')}><option value="none">{afrikaans ? 'Geen' : 'None'}</option>{availableTaskLanguages.map((language) => <option key={language} value={language}>{taskLanguageNames[language]}</option>)}</select></label>{translatedTask && <p><small>Demo translation · review pending</small><span lang={taskLanguage}>{translatedTask}</span></p>}</div>}
  </div>;
  const showDialogue = !!currentLine && !(node.type === 'check' && currentLine.text === node.question.text);
  const showLineControls = (lines.length > 1 && lineIndex < lines.length - 1) || !!(staged && shotIndex < lastShot);
  const assigned = new Set<string>();
  const characters = (staged ? staged.characters : node.characters).slice(0, 3).map((character) => {
    const position = assigned.has(character.position) ? slots.find((slot) => !assigned.has(slot))! : character.position;
    assigned.add(position);
    return { ...character, position };
  });
  // Answer feedback, wrong or right, never covers the picture (Yolandi, 2 December, screen-size rule 3): it sits directly
  // under the stage at every size, so the picture and its tap targets stay in view. One live region for the whole choice
  // or tap scene holds it: the wrong-answer line while the child can answer, then the right answer's reveal.
  const answerRegion = node.interaction.type === 'choices' || node.interaction.type === 'hotspots';
  const heldReveal = waitForMotion ? undefined : held?.spot;
  // A repeated message on the next try must still be a change to be announced, so every second try carries a
  // zero-width space. The first try is the plain text.
  const nextPicture = () => {
    if (shotIndex + 1 >= lastShot) focusAfterCut.current = true;
    setShotState((current) => (current && current.index < lastShot ? { ...current, index: current.index + 1, cause: 'cut', consumedLine: lineIndex } : current));
  };
  // The child moved focus while the cut waited for the picture to load: focus stays where the child put it.
  const releaseDeferredFocus = (event: SyntheticEvent) => {
    const spot = hotspotsHold ? (event.target as HTMLElement).closest?.('[data-answer-group] [data-spot]')?.getAttribute('data-spot') ?? undefined : undefined;
    heldListFocus.current = spot;
    if (focusDeferred.current) { focusAfterCut.current = false; focusDeferred.current = false; }
  };
  const trackPictureChoiceFocus = (event: SyntheticEvent) => {
    releaseDeferredFocus(event);
    if (!exactPictureBox) return;
    const id = (event.target as HTMLElement).closest?.('button[data-spot]')?.getAttribute('data-spot');
    pictureChoiceFocus.current = id ? { visit, id } : undefined;
  };
  const answerText = answerFeedback ? `${answerFeedback}${wrongTries % 2 === 0 ? '\u200B' : ''}` : undefined;
  return <section className={`${styles.player} ${young ? styles.young : ''} ${immersive ? styles.immersive : ''}`} aria-label="Story player" style={{ ...(inheritTheme ? {} : themeStyle(theme)), '--mp-min-target': `${minTarget}px` } as CSSProperties} onPointerDownCapture={() => { markGesture(); markActivity(); }} onKeyDownCapture={() => { markGesture(); markActivity(); }} onFocusCapture={trackPictureChoiceFocus}>
    <header className={styles.header}>
      <p className={styles.kicker}>Mystira · The Manor</p>
      <h1>{node.title ?? 'Story scene'}</h1>
      {step.progress && <p className={styles.progress}>{node.type === 'result' ? afrikaans ? 'Uitslag' : 'Result' : `${afrikaans ? 'Toneel' : 'Scene'} ${step.progress.done + 1} ${afrikaans ? 'van' : 'of'} ${step.progress.total}`}</p>}
    </header>
    <div className={styles.sceneFrame}>
    {guardedLocator && !guardedReady && <p role={currentResolvedPlate && (!currentResolvedPlate.src || imageFailed) ? 'alert' : 'status'}>
      {currentResolvedPlate && (!currentResolvedPlate.src || imageFailed)
        ? (afrikaans ? 'Hierdie prent is nie beskikbaar nie.' : 'This picture is unavailable.')
        : (afrikaans ? 'Prent laai…' : 'Loading picture…')}
    </p>}
    <div className={styles.stageWrap}>
    <div ref={attachStage} className={`${styles.stage} ${slotGuide ? styles.slotGuide : ''}`} key={`${node.id}:${step.version}`} onClick={(event) => { if (node.interaction.type === 'hotspots' && !hotspotAsChoices?.(node.id) && !held && !hotspotList && answerable && !hotspotsHold && !(event.target as HTMLElement).closest('button, [data-feedback-plate]')) { setAnswerFeedback(undefined); setFeedback(afrikaans ? 'Niks hier nie.' : 'Nothing here'); } }}>
      {node.media.video && !held?.image && !videoFailed ? <video ref={attachVideo} src={node.media.video.url} poster={node.media.video.posterUrl} controls playsInline preload="metadata" muted={muted} onError={onVideoError} onPlay={onVideoPlay} onPause={onVideoPause} onEnded={() => { onVideoEnded(); if (node.media.video?.onEnd === 'advance' && node.interaction.type === 'continue') void answer({ kind: 'continue' }); }} />
        : shownSrc && !pictureFailed ? <img key={JSON.stringify(['picture', staged?.id ?? null, exactPictureBox ? visit : null])} className={styles.media} src={shownSrc} alt={held?.image?.alt ?? (staged ? (pictureReplaced ? node.media.alt ?? staged.alt : staged.alt) : node.media.alt) ?? ''} onError={() => (staged && !pictureReplaced && !held?.image ? markShotFailed(JSON.stringify(['picture', node.id, step.version, staged.id])) : setImageFailed(true))} onLoad={(event) => { const image = event.currentTarget; const src = image.getAttribute('src') ?? ''; setPlate((current) => current?.src === src && current.visit === visit && current.width === image.naturalWidth && current.height === image.naturalHeight ? current : { src, visit, width: image.naturalWidth, height: image.naturalHeight }); }} />
          : <div className={styles.mediaFallback} role="img" aria-label={staged && !held?.image ? staged.alt : imageFailed ? held?.image?.alt ?? node.media.alt ?? 'Scene image unavailable' : 'Scene artwork'}>✦</div>}
      {(!node.media.video || videoFailed) && !held?.image && (staged ? staged.layers.filter((layer) => !failedShots.has(JSON.stringify(['layer', node.id, step.version, staged.id, layer.id]))) : node.media.layers)?.map((layer) => <img key={JSON.stringify(['layer', staged?.id ?? null, layer.id])} className={`${styles.stageLayer} ${layer.overlay ? styles.stageOverlay : ''}`} src={layer.imageUrl} alt={layer.alt} onError={staged ? () => markShotFailed(JSON.stringify(['layer', node.id, step.version, staged.id, layer.id])) : undefined} style={{ left: `${layer.left}%`, bottom: `${layer.bottom}%`, width: `${layer.width}%`, height: layer.height ? `${layer.height}%` : undefined }} />)}
      {motion && plateSize?.visit === visit && tapBox && stageSize && !pictureFailed && <div key={JSON.stringify(['motion', visit])} aria-hidden="true" className={styles.motionRevealPlane}
        style={{ left: tapBox.left, top: tapBox.top, width: tapBox.width, height: tapBox.height }}>
        <img data-motion-reveal="" alt="" src={motion.imageUrl} className={styles.motionRevealPiece}
          onLoad={(event) => { event.currentTarget.getBoundingClientRect(); /* settles the start position, so the move is animated */ setMotionArt({ visit, state: 'ready' }); }}
          onError={() => setMotionArt({ visit, state: 'failed' })}
          style={{ left: `${motion.from.x * 100}%`, top: `${motion.from.y * 100}%`,
            width: `${motion.width * 100}%`, height: `${motion.height * 100}%`,
            transitionDuration: motionStill ? '0ms' : `${motion.durationMs}ms`,
            transform: moved ? `translate(${(motion.to.x - motion.from.x) / motion.width * 100}%, ${(motion.to.y - motion.from.y) / motion.height * 100}%)` : undefined }} />
      </div>}
      {characters.map((character) => <button className={`${styles.character} ${styles[character.position]} ${reaction === character.id ? styles.reaction : ''}`} key={JSON.stringify(['cast', staged?.id ?? null, character.id])} type="button" disabled={!character.reactions?.length} aria-label={`${character.alt}${character.reactions?.length ? ', react' : ''}`} onClick={() => { setReaction(character.id); playReaction(); if (reactionTimer.current) clearTimeout(reactionTimer.current); reactionTimer.current = setTimeout(() => setReaction(undefined), 450); }}><img src={character.imageUrl} alt="" /></button>)}
      {node.interaction.type === 'roll' && answerable && <div className={`${styles.rollPanel} ${node.interaction.state === 'resolved' ? styles.rollResolved : ''}`} role="region" aria-label="Roll challenge" tabIndex={0} data-answer-group="">
        {node.interaction.state === 'ready' ? <><p>Time to test your luck!</p>{node.interaction.target && <p>Roll target <strong>{node.interaction.target}</strong> or higher</p>}<button type="button" disabled={busy} onClick={() => void answer({ kind: 'roll' })}>Roll</button></>
          : node.interaction.result && <div role="status"><p>You rolled <strong>{node.interaction.result.value}</strong>{node.interaction.target && <> vs {node.interaction.target}</>}</p><p>{node.interaction.result.message}</p></div>}
      </div>}
      {(staged ? staged.overlays : node.overlays).map((overlay) => <span className={styles.overlayRegion} key={JSON.stringify(['overlay', staged?.id ?? null, overlay.id])}><span className={styles.overlay} data-overlay tabIndex={0} style={{ left: `${overlay.anchor.x * 100}%`, top: `${overlay.anchor.y * 100}%`, transform: `translate(-${overlay.anchor.x * 100}%, -${overlay.anchor.y * 100}%)`, maxWidth: overlay.maxWidth ? `${overlay.maxWidth * 100}%` : undefined }}>{overlay.text}</span></span>)}
      {node.interaction.type === 'hotspots' && !hotspotAsChoices?.(node.id) && !held && !hotspotList && answerable && <div className={styles.tapLayer} data-tap-layer="" style={tapBox && stageSize ? { left: `${tapBox.left / stageSize.width * 100}%`, top: `${tapBox.top / stageSize.height * 100}%`, width: `${tapBox.width / stageSize.width * 100}%`, height: `${tapBox.height / stageSize.height * 100}%` } : undefined}>{pictureSpots.map((spot) => <button key={spot.id} type="button" className={`${styles.hotspot} ${shownSrc?.includes('/mummys-party/layouts/') ? styles.demoPlateHotspot : ''} ${spot.region.y < .25 ? styles.hotspotTop : ''} ${reveal && node.interaction.type === 'hotspots' && node.interaction.local?.correctId === spot.id ? styles.revealed : ''}`} style={hotspotStyle(spot)} aria-label={spot.label} data-spot={spot.id} aria-pressed={selected?.kind === 'hotspot' && selected.hotspotId === spot.id} disabled={busy} onClick={() => choose({ kind: 'hotspot', hotspotId: spot.id })}><span>{spot.label}</span></button>)}</div>}
      {node.media.video?.skippable && node.interaction.type === 'continue' && <button className={styles.skip} type="button" disabled={busy} onClick={() => void answer({ kind: 'continue' })}>{afrikaans ? 'Slaan video oor' : 'Skip video'}</button>}
    </div>
    {/* The scene's one answer live region, directly under the picture. It never unmounts while the scene shows, so a
        screen reader hears the wrong line and then the reveal from the same place. */}
    {answerRegion && <div role="status" aria-atomic="true" data-answer-feedback="">
      {heldReveal ? <div key="reveal" ref={showFeedback} className={`${styles.feedback} ${styles.feedbackBelow}`}>{heldReveal.imageUrl && <img className={styles.revealImage} src={heldReveal.imageUrl} alt={heldReveal.alt ?? heldReveal.text} />}<p className={styles.revealText}>{heldReveal.text}</p></div>
        : answerText && <p key={wrongTries} ref={showFeedback} className={`${styles.feedback} ${styles.feedbackBelow}`}>{answerText}</p>}
    </div>}
    </div>
    {videoFailed && <p role="status" className={styles.feedback}>{afrikaans ? 'Die video kon nie speel nie. Lees die toneel en gaan dan voort.' : 'The video could not play. Read the scene, then carry on.'}</p>}
    {prompt}
    {/* Keep announcements mounted when a silent scene has no dialogue card. */}
    <p className={styles.announcer} aria-live="polite" aria-atomic="true">{showDialogue ? `${speaker?.name ?? (afrikaans ? 'Verteller' : 'Narrator')}: ${currentLine.text}` : ''}</p>
    {staged && <p className={styles.announcer} aria-live="polite" aria-atomic="true" data-shot-announcer="">{shotAnnouncement}</p>}
    {(showDialogue || showLineControls) && <div className={styles.dialogue}>
      {showDialogue && <><div className={styles.speaker}>{/* Keyed by picture: a new speaker gets a new element. Reusing one and changing its src keeps the browser painting the previous speaker's face until the new picture loads (Yolandi's desktop run, P6). */}{speaker?.avatarUrl && <img key={speaker.avatarUrl} src={speaker.avatarUrl} alt="" />}<strong style={{ color: speaker?.colour }}>{speaker?.name ?? (afrikaans ? 'Verteller' : 'Narrator')}</strong></div><p><ReadalongText text={currentLine.text} words={readalongWords} elapsedMs={reading?.elapsedMs} durationMs={reading?.durationMs} readingClassName={styles.readingWord} wordClassName={styles.seekWord} onSeek={seekToWord} /></p></>}
      {showDialogue && node.type !== 'check' && comparison && <div className={styles.languageBar}><label><span aria-hidden="true">🌐</span> {afrikaans ? 'Tweede taal' : 'Second language'} <select name="second-language" value={shownSecond} onChange={(event) => chooseSecond(event.target.value as SecondLanguage)}><option value="none">{afrikaans ? 'Geen' : 'None'}</option>{(['en', 'af', 'de'] as const).filter((language) => language !== locale).map((language) => <option key={language} value={language}>{afrikaans ? { en: 'Engels', af: 'Afrikaans', de: 'Duits' }[language] : { en: 'English', af: 'Afrikaans', de: 'German' }[language]}</option>)}</select></label></div>}
      {showLineControls && <div className={styles.lineControls}>{lines.length > 1 && lineIndex < lines.length - 1 && <button type="button" disabled={!!held} onClick={() => { if (!node.media.video) stopMedia(); setLineIndex((index) => index + 1); }}>{afrikaans ? 'Volgende sin' : 'Next sentence'}</button>}{staged && shotIndex < lastShot && <button type="button" disabled={!!held} onClick={nextPicture}>{afrikaans ? 'Volgende prent' : 'Next picture'}</button>}</div>}
    </div>}
    {comparison && comparedTo && <LanguageExplorer key={`language:${node.id}:${lineIndex}`} pair={comparison} locale={locale} second={comparedTo} ageGroupId={step.ageGroupId} muted={muted} onExplore={() => stopMedia()} registerStop={registerComparisonStop} />}
    {standaloneWordTools && <WordTools key={`words:${node.id}:${lineIndex}`} items={standaloneWordTools} locale={locale} ageGroupId={step.ageGroupId} muted={muted} onStart={() => stopMedia()} registerStop={registerWordToolsStop} />}
    {narrationAllowed && node.type !== 'terminal' && (lines.length > 0 || !!node.task?.audioUrl || node.interaction.type !== 'continue') && <div className={styles.audioTools} role="group" aria-label={afrikaans ? 'Klankkontroles' : 'Audio controls'}>
      <button type="button" aria-pressed={narrationEnabledNow} onClick={() => { const next = !narrationEnabledNow; setNarration(next); stopMedia(); if (!next && held) setHeldReady(true); if (next && !held) playLines(lineIndex); }}><span aria-hidden="true">{narrationEnabledNow ? '🔊' : '🔇'}</span><span>{afrikaans ? narrationEnabledNow ? 'Vertelling aan' : 'Vertelling af' : narrationEnabledNow ? 'Narration on' : 'Narration off'}</span></button>
      {lines.length > 0 && <button type="button" disabled={!!held} onClick={() => playLines(node.feedback ? 0 : lineIndex)}><span aria-hidden="true">↻</span><span>{afrikaans ? 'Speel sin weer' : 'Replay line'}</span></button>}
      {!muted && <NarrationControls status={narrator.narration.status} afrikaans={afrikaans} onPause={narrator.pause} onResume={resumeNarration} onPlay={retryNarration} />}
    </div>}
    {node.type === 'check' && <p role="status" className={styles.banner}>{node.attempt === 1 ? 'Only the first try counts' : 'This try does not count for the score'}</p>}
    {node.type === 'research' && node.yourAnswer && <p role="status" className={styles.banner}>You chose: {node.yourAnswer}</p>}
    {node.interaction.type === 'choices' && answerable && !held && <div data-answer-group="" className={`${styles.choices} ${wrongMotion ? styles.wrongMotion : ''}`} role="group" aria-label="Choices">{node.interaction.options.map((option) => <button key={option.id} type="button" className={reveal && node.interaction.type === 'choices' && node.interaction.local?.correctId === option.id ? styles.revealed : ''} aria-pressed={selected?.kind === 'choice' && selected.choiceId === option.id} disabled={busy} onClick={() => choose({ kind: 'choice', choiceId: option.id })}>{option.label}</button>)}</div>}
    {node.interaction.type === 'hotspots' && hotspotAsChoices?.(node.id) && answerable && !held && <div data-answer-group="" className={`${styles.choices} ${wrongMotion ? styles.wrongMotion : ''}`} role="group" aria-label="Choices">{node.interaction.spots.map((spot) => <button key={spot.id} type="button" className={reveal && node.interaction.type === 'hotspots' && node.interaction.local?.correctId === spot.id ? styles.revealed : ''} aria-pressed={selected?.kind === 'hotspot' && selected.hotspotId === spot.id} disabled={busy} onClick={() => choose({ kind: 'hotspot', hotspotId: spot.id })}>{spot.label}</button>)}</div>}
    {node.interaction.type === 'hotspots' && !hotspotAsChoices?.(node.id) && !hotspotList && answerable && !held && semanticSpotIds.size > 0 && <div data-answer-group="" className={styles.choices} role="group" aria-label="Choose an object">{node.interaction.spots.filter((spot) => semanticSpotIds.has(spot.id)).map((spot) => <button key={spot.id} data-spot={spot.id} type="button" aria-pressed={selected?.kind === 'hotspot' && selected.hotspotId === spot.id} disabled={busy} onClick={() => choose({ kind: 'hotspot', hotspotId: spot.id })}>{spot.label}</button>)}</div>}
    {node.interaction.type === 'hotspots' && !hotspotAsChoices?.(node.id) && !held && hotspotList && answerable && <div data-answer-group="" className={`${styles.choices} ${styles.mobileHotspotChoices} ${wrongMotion ? styles.wrongMotion : ''}`} role="group" aria-label={afrikaans ? 'Kies ’n voorwerp' : 'Choose an object'}>{node.interaction.spots.map((spot) => <button key={spot.id} data-spot={spot.id} type="button" className={reveal && node.interaction.type === 'hotspots' && node.interaction.local?.correctId === spot.id ? styles.revealed : ''} aria-pressed={selected?.kind === 'hotspot' && selected.hotspotId === spot.id} disabled={busy} onClick={() => choose({ kind: 'hotspot', hotspotId: spot.id })}>{spot.label}</button>)}</div>}
    {node.interaction.type === 'sequence' && answerable && <div data-answer-group="" tabIndex={-1} className={wrongMotion ? styles.wrongMotion : undefined}><SequenceView key={`${step.sessionId}:${node.id}:${step.version}`} items={node.interaction.items} disabled={busy} revealId={sequenceRevealId} onEdit={() => { stopMedia(); setSelected(undefined); setFeedback(undefined); setSequenceRevealId(undefined); }} onDone={submitSequence} /></div>}
    {node.interaction.type === 'inspect' && answerable && <div data-answer-group="" tabIndex={-1} className={wrongMotion ? styles.wrongMotion : undefined}><InspectView key={`${step.sessionId}:${node.id}:${step.version}`} document={node.interaction.document} minMarks={node.interaction.minMarks ?? 1} disabled={busy} revealIds={inspectRevealIds} onEdit={() => { stopMedia(); setSelected(undefined); setFeedback(undefined); setInspectRevealIds([]); }} onDone={submitInspect} /></div>}
    {node.interaction.type === 'pattern' && answerable && <div data-answer-group="" tabIndex={-1} className={wrongMotion ? styles.wrongMotion : undefined}><PatternView key={`${step.sessionId}:${node.id}:${step.version}`} steps={node.interaction.steps} demo={node.interaction.demo} disabled={busy} onEdit={() => { stopMedia(); setSelected(undefined); setFeedback(undefined); }} onDone={submitPattern} /></div>}
    {node.interaction.type === 'keypad' && answerable && <div data-answer-group="" tabIndex={-1} className={wrongMotion ? styles.wrongMotion : undefined}><KeypadView key={`${step.sessionId}:${node.id}:${step.version}`} maxLength={node.interaction.maxLength} reference={node.interaction.reference} disabled={busy} onEdit={() => { stopMedia(); setSelected(undefined); setFeedback(undefined); }} onDone={submitKeypad} /></div>}
    {node.interaction.type === 'count' && answerable && <div data-answer-group="" tabIndex={-1} className={wrongMotion ? styles.wrongMotion : undefined}><CountView key={`${step.sessionId}:${node.id}:${step.version}`} targets={node.interaction.targets} stage={stageElement} pictureArea={countPictureArea} placements={countPlaced} disabled={busy} onEdit={() => { stopMedia(); setSelected(undefined); setFeedback(undefined); }} onDone={submitCount} /></div>}
    {answerable && sequenceRevealId && node.interaction.type === 'sequence' && <p role="status" className={styles.feedback}>Look at {node.interaction.items.find((item) => item.id === sequenceRevealId)?.label} and try that position again.</p>}
    {answerable && inspectRevealIds.length > 0 && node.interaction.type === 'inspect' && <p role="status" className={styles.feedback}>Look again at {inspectRevealIds.map((id) => inspectParts.find((part) => part.id === id)?.text).join(', ')}.</p>}
    {answerable && feedback && <p role="status" className={styles.feedback}>{feedback}</p>}
    {held && !held.spot && <div className={styles.feedback} role="status"><p>{held.line.text}</p>{!heldReady && <button type="button" onClick={() => { stopMedia(); setHeldReady(true); }}>{afrikaans ? 'Gaan voort sonder klank' : 'Continue without audio'}</button>}{heldBlocked && !muted && <button type="button" onClick={() => heldPlay.current?.()}>{afrikaans ? 'Speel' : 'Play'}</button>}</div>}
    </div>
    {node.type === 'result' && <aside className={styles.feedback} aria-label="Lesson result">{node.total > 0 && <p>{node.correctFirstTry} of {node.total} correct on the first try</p>}{node.key && <div className={styles.resultKey}>{node.key.iconUrl && !keyImageFailed ? <img src={node.key.iconUrl} alt="" onError={() => setKeyImageFailed(true)} /> : <span aria-hidden="true">✦</span>}<strong>{node.key.label}</strong></div>}</aside>}
    {node.type !== 'terminal' && <div className={styles.actions}>
      <button type="button" disabled={busy || !step.canGoBack} hidden={!step.canGoBack} onClick={() => void answer({ kind: 'back' })}><span aria-hidden="true">←</span> {afrikaans ? 'Terug' : 'Back'}</button>
      {node.type === 'result' ? startRequest && answerable && <button className={styles.next} data-answer-next="" type="button" disabled={busy} onClick={() => void playAgain()}>{afrikaans ? 'Speel weer' : 'Play again'}</button>
        : held ? <button className={styles.next} type="button" disabled={busy || !heldReady || waitForMotion} onClick={() => void answer(held.answer, wrongTries)}>{afrikaans ? 'Volgende' : 'Next'}</button>
        : node.type === 'check' ? answerable ? <button className={styles.next} data-answer-next="" type="button" disabled={busy || !selected} onClick={() => { if (selected) void answer(selected); }}>That's my answer</button> : null
          : node.interaction.type === 'continue' ? answerable ? <button className={styles.next} data-answer-next="" type="button" disabled={busy} onClick={() => void answer({ kind: 'continue' })}>{afrikaans ? 'Volgende' : 'Next'}</button> : null
            : node.interaction.type === 'roll' && node.interaction.state === 'resolved' ? answerable ? <button ref={rollContinue} className={styles.next} data-answer-next="" type="button" disabled={busy} onClick={() => void answer({ kind: 'continue' })}>Continue adventure</button> : null
              : node.interaction.type !== 'roll' && node.interaction.type !== 'choices' && node.interaction.type !== 'hotspots' && node.interaction.type !== 'sequence' && node.interaction.type !== 'inspect' && node.interaction.type !== 'pattern' && node.interaction.type !== 'keypad' && node.interaction.type !== 'count' ? <p role="status">This interaction is not available in the core preview yet.</p> : null}
    </div>}
    {notesEnabled && (isDemoMode || grownUpAuthorized) && node.rationale && <aside className={styles.notes}><h2>Grown-up note</h2><p>{node.title}</p><p>{node.rationale.differs ? 'Different for each child' : 'Same for every child'}</p><p>{node.rationale.text}</p></aside>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
