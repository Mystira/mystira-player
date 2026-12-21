import { createElement, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Player, type NarrationEventDetail, type PlayerHandle, type PlateImageResolver } from '../player/Player';
import { createBilingualPresentationLookup, type LanguagePairLookup } from '../player/bilingualPresentation';
import type { Answer, Engine, StartSessionRequest, Step } from '../engine/types';
import { PLAYER_CAPABILITIES } from '../schema/step';
import type { SecondLanguage } from '../player/LanguageExplorer';
import playerCss from '../player/Player.module.css?inline';
import languageExplorerCss from '../player/LanguageExplorer.module.css?inline';

const elementCss = `
:host { display:block; min-height:0; font-family:Inter,ui-rounded,system-ui,sans-serif; color:var(--mp-text); --mp-bg:#1a0d2e; --mp-surface:#2a1a4a; --mp-text:#f5e6d3; --mp-muted:#d1c0df; --mp-accent:#ffc17a; --mp-read-text:#1a0d2e; --mp-read-bg:#ffc17a; --mp-overlay:#1a0d2e; --mp-radius:1rem; --mp-glow:0 0 20px rgba(232,149,74,.3); }
:host([theme="mystira-light"]) { --mp-bg:#f5f3ed; --mp-surface:#fff; --mp-text:#202838; --mp-muted:#4c5668; --mp-accent:#55358f; --mp-read-text:#fff; --mp-read-bg:#55358f; --mp-overlay:#fff; --mp-glow:0 2px 14px #20283822; }
:host([theme="mystira-dark"]) { --mp-bg:#151927; --mp-surface:#272e42; --mp-text:#f6f6fa; --mp-muted:#c4ccdc; --mp-accent:#c8a8ff; --mp-read-text:#151927; --mp-read-bg:#c8a8ff; --mp-overlay:#202637; --mp-glow:0 2px 18px #0008; }
:host([theme="mystira-bright"]) { --mp-bg:#fff7d9; --mp-surface:#fff; --mp-text:#262044; --mp-muted:#51486f; --mp-accent:#7032a0; --mp-read-text:#fff; --mp-read-bg:#7032a0; --mp-overlay:#fff; --mp-glow:0 2px 14px #7032a033; }
*,*::before,*::after { box-sizing:border-box; }
[part="player"] { min-height:100%; height:100%; }
[part="player"][data-host-text-size] { overflow-wrap:anywhere; }
[part="end-cta"] { display:none; }
:host([data-complete]) [part="end-cta"] { display:block; }
${playerCss.replace(/min-height:100vh/g, 'min-height:100%')}
${languageExplorerCss}`;

/** `second-language` is optional. Absent: the player restores the child's session choice. Any value other than en, af or de means none. */
function secondLanguageAttribute(value: string | null): SecondLanguage | undefined {
  if (value === null) return undefined;
  return value === 'en' || value === 'af' || value === 'de' ? value : 'none';
}

/**
 * The presentation capabilities this Player build supports (staged-scenes requirement 3.1): an immutable snapshot of
 * `PLAYER_CAPABILITIES`, the list `checkStep` uses. A Host reads it before it projects a Step and sends only Steps whose
 * `presentation.requires` it covers. Frozen, so nothing a Host does to it can change what the Player accepts.
 */
const CAPABILITY_SNAPSHOT: readonly string[] = Object.freeze([...PLAYER_CAPABILITIES]);

export class MystiraPlayerElement extends HTMLElement {
  static observedAttributes = ['theme', 'music', 'locale', 'notes', 'second-language', 'text-size'];
  /** Readable before an element exists or is connected. */
  static get capabilities(): readonly string[] { return CAPABILITY_SNAPSHOT; }

  private reactRoot?: Root;
  private mount?: HTMLDivElement;
  private hostEngine?: Engine;
  private plateResolver?: PlateImageResolver;
  private startRequest?: StartSessionRequest;
  private resumeId?: string;
  private sessionKey = 0;
  private isMuted = false;
  private presentationLookup?: LanguagePairLookup;
  private hadGesture = false;
  private playerHandle = createRef<PlayerHandle>();

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = elementCss;
    shadow.append(style);
    this.mount = document.createElement('div');
    this.mount.setAttribute('part', 'player');
    shadow.append(this.mount);
    const end = document.createElement('div');
    end.setAttribute('part', 'end-cta');
    const slot = document.createElement('slot');
    slot.name = 'end-cta';
    end.append(slot);
    shadow.append(end);
  }

  /** Read-only: readable before `start()` and before the element is connected. There is no setter. */
  get capabilities(): readonly string[] { return CAPABILITY_SNAPSHOT; }

  get engine(): Engine | undefined { return this.hostEngine; }
  set engine(value: Engine | undefined) { this.hostEngine = value; this.renderPlayer(); }

  /** Trusted host callback for picture-box plates. No resolver or Blob is accepted from Step JSON. */
  set plateImageResolver(value: PlateImageResolver | undefined) { this.plateResolver = value; this.renderPlayer(); }

  get muted(): boolean { return this.isMuted; }
  set muted(value: boolean) { this.isMuted = Boolean(value); this.renderPlayer(); }

  set presentation(value: unknown) { this.presentationLookup = createBilingualPresentationLookup(value); this.renderPlayer(); }

  connectedCallback(): void {
    if (!this.reactRoot && this.mount) this.reactRoot = createRoot(this.mount);
    this.renderPlayer();
    this.emit('mp-ready', { capabilities: CAPABILITY_SNAPSHOT });
  }

  disconnectedCallback(): void {
    this.reactRoot?.unmount();
    this.reactRoot = undefined;
    this.startRequest = undefined;
    this.resumeId = undefined;
    this.removeAttribute('data-complete');
  }

  attributeChangedCallback(name: string, _previous: string | null, value: string | null): void {
    if (name === 'text-size') {
      // Match the App's integer reading-size choices, preserving the browser's root font scale.
      // Update only shadow-local CSS: React's focused controls and session state stay untouched.
      if (value !== null && /^1[3-9]$/.test(value)) {
        this.mount?.style.setProperty('--mp-host-text-size', Number(value) / 16 + 'rem');
        this.mount?.setAttribute('data-host-text-size', '');
      } else {
        this.mount?.style.removeProperty('--mp-host-text-size');
        this.mount?.removeAttribute('data-host-text-size');
      }
      return;
    }
    this.renderPlayer();
  }

  start(request: StartSessionRequest): void {
    if (!this.hostEngine) throw new Error('Assign an Engine before calling start.');
    this.startRequest = request;
    this.resumeId = undefined;
    this.hadGesture = navigator.userActivation?.hasBeenActive ?? false;
    this.sessionKey += 1;
    this.removeAttribute('data-complete');
    this.renderPlayer();
  }

  resume(sessionId: string): void {
    if (!this.hostEngine) throw new Error('Assign an Engine before calling resume.');
    this.startRequest = undefined;
    this.resumeId = sessionId;
    this.hadGesture = navigator.userActivation?.hasBeenActive ?? false;
    this.sessionKey += 1;
    this.removeAttribute('data-complete');
    this.renderPlayer();
  }

  /**
   * For a Host to call when its own speech surface starts. Pauses recorded narration (position kept, Resume offered, no auto-resume)
   * stops browser speech for the current line, and stops a playing task guide clip without starting the line that follows it. Never starts audio. Does nothing before mount, while idle or after unmount.
   */
  pauseNarration(): void {
    this.playerHandle.current?.pauseNarration();
  }
  private emit(name: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private onStep = (step: Step): void => {
    const { node, sessionId } = step;
    this.emit('mp-node-enter', { sessionId, nodeId: node.id, nodeType: node.type, ...(node.music ? { music: node.music.profile } : {}), exitAllowed: node.exitAllowed ?? true });
    if (node.type === 'result' || node.type === 'terminal') {
      this.setAttribute('data-complete', '');
      this.emit('mp-complete', { sessionId });
    } else this.removeAttribute('data-complete');
  };

  private onNarration = ({ sessionId, nodeId, state }: NarrationEventDetail): void => {
    this.emit('mp-narration', { sessionId, nodeId, state });
  };
  private onAnswer = (sessionId: string, nodeId: string, answerKind: Answer['kind']): void => {
    this.emit('mp-answer', { sessionId, nodeId, answerKind });
  };

  private renderPlayer(): void {
    if (!this.reactRoot) return;
    if (!this.hostEngine || (!this.startRequest && !this.resumeId)) {
      this.reactRoot.render(null);
      return;
    }
    this.reactRoot.render(createElement(Player, {
      key: this.sessionKey,
      engine: this.hostEngine,
      resolvePlateImage: this.plateResolver,
      ...(this.startRequest ? { startRequest: this.startRequest } : { resumeSessionId: this.resumeId }),
      notesEnabled: this.getAttribute('notes') === 'on',
      grownUpAuthorized: this.getAttribute('notes') === 'on',
      inheritTheme: true,
      muted: this.isMuted,
      locale: this.getAttribute('locale') === 'af' ? 'af' : 'en',
      languagePair: this.presentationLookup,
      secondLanguage: secondLanguageAttribute(this.getAttribute('second-language')),
      initialGesture: this.hadGesture,
      onStep: this.onStep,
      onAnswer: this.onAnswer,
      onError: (kind, retryable) => this.emit('mp-error', { kind, retryable }),
      onNarration: this.onNarration,
      ref: this.playerHandle,
    }));
  }
}

export function defineMystiraPlayer(): void {
  if (!customElements.get('mystira-player')) customElements.define('mystira-player', MystiraPlayerElement);
}
