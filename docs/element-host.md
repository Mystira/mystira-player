# Embedding the player

Build with `pnpm build`, then serve `dist/`. The plain HTML host example is at `/element-host.html`; it loads `/mystira-player.js`. The element bundle includes React and its shadow styles, so the host does not load the generated CSS file. React hosts can also import the `Player` export from `src/element/index.ts` in this source repository.

```html
<script type="module" src="/mystira-player.js"></script>
<mystira-player theme="mystira-light" music="host" locale="en" second-language="none" notes="off">
  <div slot="end-cta">Host end action</div>
</mystira-player>
<script type="module">
  const player = document.querySelector('mystira-player');
  player.engine = hostEngine; // Implements startSession, resumeSession and respond.
  player.presentation = { version: 1, pairs: [
    { sceneId: 'gate', lineIndex: 0,
      en: { text: 'Fire', clipUrl: '/clips/fire-en.mp3' },
      af: { text: 'Vuur', clipUrl: '/clips/fire-af.mp3' },
      de: { text: 'Feuer' } }, // optional; no clipUrl means the browser's German voice
  ] };
  player.addEventListener('mp-node-enter', ({ detail }) => updateHostChrome(detail));
  player.start({ activityId: 'story', players: [{ type: 'Profile', profileId: 'selected-profile' }] });
</script>
```

The host supplies the authorized `Engine`, calls `start(request)` after an appropriate user gesture, or calls `resume(sessionId)` with its existing session. `muted` is a Boolean property. `notes="on"` means the host has authorized grown-up notes. The element owns only its scene surface; the host owns authentication, session persistence, page chrome, navigation, awards, music and telemetry. A removed element aborts requests and stops its media; the host should call `resume` after remount.

`presentation` is an optional host-supplied `BilingualPresentationV1` property. Each pair identifies a scene and displayed zero-based line index, exact English and Afrikaans text, and two recorded clip URLs. The active Step's text and audio URL must match one side before Compare appears. Missing, malformed, duplicate or stale pairs leave ordinary playback intact. Optional links use stable IDs and exact UTF-16 `{start,end,text}` spans in each sentence; invalid links are omitted. Optional timing names its clip URL, supplies ordered word spans with millisecond bounds, and needs the host's `verified: true` assertion before moving highlights appear. The host must retain separate evidence of audible review or label provisional demo use clearly. Invalid or unverified timing leaves the pair readable without moving highlights. A host should serve the referenced clips itself; the player never generates or fetches narration from a voice service. `src/element/index.ts` exports the TypeScript record type for source consumers. The element also forwards `locale="af"` to available Afrikaans controls, but its full UI chrome is not yet a complete locale pack.

Timing marked `verified: true` also highlights the active word in ordinary dialogue while its exact recorded clip plays. Pause, mute, line changes and stop clear the highlight. The player also reads `wordTimings` on a Step line that has a recorded `audioUrl`, mapping each word to the line text in order; a missing word or backwards timing disables the highlight for that line. Every highlight is checked against the duration of the clip actually playing: timing whose last word ends more than 100 ms after the clip, or before half of it, is treated as made for a different recording and is not shown. A host claiming pedagogical acceptance must check word boundaries against audible playback and the clip duration; matching a file's metadata duration alone does not establish alignment. The Mummy's Party demo uses product-owner accepted pilot timing while that review remains open. Video has no readalong layer yet.

An optional `soundSpelling` item can name an exact Afrikaans word span, `reviewed: true`, and allowed `ageGroups`. `sound.groups` supplies separate ordered grapheme clips that concatenate to the word, followed by `blendClipUrl` and `wordClipUrl`; `spell` supplies one letter-name clip per letter. Either action can be provided independently. The player omits incomplete actions and hides both outside the specified age groups. The host is responsible for approval evidence behind `reviewed: true`; the bundled Mummy's Party `binne` exercise is enabled only as provisional demo content pending Afrikaans-speaking educator review. The tools appear wherever the Afrikaans line is shown: inside Compare when Afrikaans is the second language, and below the dialogue when Afrikaans is the story language and no second language is chosen. A clip that fails to load or play shows "This sound is not available right now." and resets the control.

## Second language

The Player shows a **Second language** selector whenever the host supplies `presentation` and the scene has no video and is not a check. It starts at **None**, lists the languages other than the story language (English, Afrikaans, German), and the child's choice lasts for the browser session (`sessionStorage` key `mp:second-language`, within the `mp:` prefix the element is allowed to use). The host can set the starting value with the `second-language` attribute (`en`, `af` or `de`; any other value means none), the `secondLanguage` prop on the React `Player`, or `?second=` in the standalone demo. An explicit host value wins when the player starts; without one, the session choice is restored. Compare appears only when the chosen language exists on the current pair.

German is an optional, additive `de: { text, clipUrl? }` entry inside version 1; it does not change the version. Invalid German is dropped on its own and never removes the English/Afrikaans pair, and a German clip must differ from both other clips. Without `clipUrl` the player speaks the text with the browser's `de-DE` speech voice; whether that voice exists, and how it sounds, depends on the device. If the device lists no German voice (checked again when the browser reports its voices), the German replay is disabled and the panel says so. German comparison shows no English–Afrikaans phrase links and no Afrikaans word tools. The bundled Mummy's Party German for the first piece is unreviewed demo text and needs a German speaker's review before it is used as teaching content.

The element emits bubbling, composed `mp-ready`, `mp-node-enter`, `mp-answer`, `mp-complete` and `mp-error` events. `mp-answer` contains the answer **kind** only, never values or participant identity. Treat `mp-complete` as a notification and read authoritative completion and awards from the host session; repeated completion after Back is possible. The current element supports host-owned music (`music="host"`) and English UI chrome (`locale="en"`). Self-owned music, locale packs, typed unsupported-node details and the Blazor bridge remain in later integration work. The element also emits `mp-narration`, described under [Read to Me narration](#read-to-me-narration).

## Host reply and Step limits

The Player checks each untrusted Host reply and each `Step` before schema validation, including fields that the schema would otherwise discard. A reply over any limit is rejected as an unsupported scene. The same limits apply to a conflict reply's `currentStep`. These are ceilings, not recommended content sizes.

| Limit | Maximum |
| --- | ---: |
| Counted payload size | 2,097,152 UTF-8 bytes |
| Traversed values | 20,000 |
| Nesting depth | 64 |
| Keys per object | 512 |
| Entries per array | 4,096 |
| Length per string | 65,536 UTF-16 code units |

Payload size counts UTF-8 bytes in object keys and string values, plus 8 bytes for each primitive value. Shared object references are allowed and counted each time they are traversed; cyclic references are rejected. These traversal limits include unknown fields. They are a guard on the JavaScript value returned by the Host, not a promise that serialized JSON of that value has the same byte count.

Host object containers must be plain objects (including null-prototype objects) or ordinary arrays. Symbol-keyed, non-enumerable (other than array `length`) and accessor properties are rejected, as are exotic objects; proxy operations that throw also fail validation.

The `Step` schema also caps `players` at 32, `prefetch` at 128 and `presentation.requires` at 64. For each node, the schema caps `media.layers`, `media.shots` and `overlays` at 128 each, `characters` at 32, `speakers` at 128 and `lines` at 256. Each shot's `layers` and `overlays` are capped at 128 and its `characters` at 32. Each narration or dialogue line's `wordTimings` is capped at 4,096. Further node rules still apply: a scene or shot may have at most 3 characters in distinct positions. A Host should bound its projection before calling the Player; the Player rejects an invalid Step rather than truncating it.

## Capabilities

A Host reads which presentation capabilities this Player build supports before it projects a Step, and sends only Steps whose `presentation.requires` the list covers.

```js
await customElements.whenDefined('mystira-player');
const Player = customElements.get('mystira-player');
Player.capabilities;                 // on the class: no element needed
document.querySelector('mystira-player').capabilities;   // on an element, before or after start()
player.addEventListener('mp-ready', ({ detail }) => detail.capabilities);   // the same list, on connect
```

- **Value:** a frozen array of `<name>@<major>` strings, for example `['stage.picture@1', 'stage.layers@1', 'stage.cast@1', 'stage.hotspots@1', 'audio.clips@1', 'feedback.lines@1', 'speakers.bound@1', 'stage.shots@1']`. Read it rather than copy this example; it changes when the Player adds a capability.
- **Read-only:** the property has no setter, and the array is frozen, so pushing to it, writing an index or assigning the property throws in strict code. Nothing a Host does to it changes what the Player accepts. It is a snapshot of the same `PLAYER_CAPABILITIES` list that validates every Step.
- **`mp-ready`:** fires once when the element is connected, with `detail.capabilities` set to the same frozen list. It fires during `customElements.define` for elements already in the page, so a Host that needs the event must add its listener before the element is defined or connected. The property works at any time.
- **Not reported:** a capability missing from the list, for example `stage.clock@1` today, means a Step that requires it shows the Unsupported_State and is never answered. A Step that uses a capability's fields without listing it in `requires` is invalid on every Player.
- **Unsupported notification:** today this is `mp-error` with `{ kind: 'unsupported', retryable: false }`. It does not yet name the scene or the missing capabilities; that payload is still open (staged-scenes S4, requirement 3.2).

The four built-in themes are `manor`, `mystira-light`, `mystira-dark` and `mystira-bright`. The host can override `--mp-bg`, `--mp-surface`, `--mp-text`, `--mp-muted`, `--mp-accent`, `--mp-overlay`, `--mp-radius` and `--mp-glow` on the element. Size the element in host CSS. The player does not change the host URL or install global event listeners.

Use the optional `text-size` attribute to pass the host's reading size to story text and standard controls inside the Player. Values are integer strings from `"13"` to `"19"`, matching the Mystira App's settings. They are pixel equivalents at a 16px root font size and scale in rem, so browser font size and zoom still apply. Removing the attribute or setting any other value restores the Player's original `1.1rem` base. Updating the attribute preserves focus and does not restart playback or change the session. It does not set the page, fixed title styling, artwork dimensions, or minimum tap targets.

For the legacy Blazor story bridge and host-owned roll protocol, see [Blazor interop](./blazor-interop.md). Roll is an opt-in host capability; the bundled local demo does not author or resolve rolls.

## Read to Me narration

These rules cover recorded narration for the embedded Read to Me pilot. The product rules (approval, catalogue, voice rights, age eligibility, telemetry) belong to the Host and the workspace specs, not to the player. The player-side requirements are in `.kiro/specs/read-to-me-pilot/requirements.md`.

### Gesture rule

Narration starts only after a user gesture, for every age group. This gate covers every automatic start: the task guide clip, a recorded line and browser speech for a line with no clip. Replay, Play and Resume are gestures themselves.

- `start(request)` and `resume(sessionId)` read `navigator.userActivation.hasBeenActive` when they are called. If the page has already had a gesture, narration may begin when the first step arrives.
- A pointer or key press inside the player also counts, and starts the first line if it was waiting.
- If the browser has no `navigator.userActivation`, `start` and `resume` always record that there was no earlier gesture, even when the Host calls them from its own click handler, because the element cannot see the Host's click. The first step then waits, and narration begins when the child presses a pointer or key inside the player (or Replay, Play or Resume). The element has no way for a Host to pass a gesture in.
- The React `Player` export takes an `initialGesture` prop with the same meaning. It defaults to `false`. The standalone app passes it after its Start button.
- A scene video's sound follows the same gate. The video never plays by itself, and a play before any gesture (at `start` or inside the player) is paused. While the video plays, no line, task clip or speech plays over it. Mute pauses it, and unmuting starts nothing: a video the child played while muted is paused when sound comes back. A change of story language or second language stops narration and leaves a playing video alone.

### Media URL rule

The player plays only the audio URLs in the Step: a line's `audioUrl` and the task guide's `audioUrl`. It makes no other narration request, and it does not prefetch the next line or scene. The Host supplies authorized, stable URLs. A URL that expires mid-session fails the clip and leaves the line silent (see below).

### `pauseNarration()`

Call `pauseNarration()` on the element when the Host's own speech surface starts, so the two voices do not overlap. Call it before the Host's speech begins.

- A recorded clip that is playing pauses as if the child had pressed Pause. The position is kept, the Resume control is offered, and nothing resumes it automatically.
- Browser speech for the current line cannot be paused and resumed, so it is stopped.
- A task guide clip that is playing (the instruction audio before the first line, or one replayed with the instruction button) is stopped too, and the line that would have followed it does not start. The guide plays outside the narration layer, so it cannot be resumed and sends no `mp-narration` event. The child restarts narration with **Replay line**, which plays the guide again and then the line.
- Audio the Player plays outside the narration layer is stopped too, and cannot be resumed: a comparison replay, a word tool (sound-spelling) clip, and the narration of a correct-answer reveal. None of these sends an `mp-narration` event. A reveal stays on screen and its **Next** control becomes available without waiting for the audio, so the child continues when ready; the Player never continues by itself.
- It never starts audio. It does nothing before mount, while idle, when the clip is already paused, or after the element is removed.

```html
<script type="module">
  hostSpeech.addEventListener('start', () => player.pauseNarration());
</script>
```

React hosts get the same method through `ref` on the `Player` export. The ref is a `PlayerHandle`, `{ pauseNarration: () => void }`. It is safe to call at any time.

### `mp-narration`

The element dispatches `mp-narration` on every host-facing narration change. The event bubbles and is composed. Its detail is exactly `{ sessionId, nodeId, state }`. It carries no text, URL or timing value, and no language or answer.

| `state` | When it fires |
| --- | --- |
| `started` | A recorded line was asked to play (including the next line), the child pressed Play on a blocked clip, or a word was activated on a clip that had ended. It is sent when the request is made, before the browser has allowed it. If the browser blocks the clip, no event follows until the child presses Play (`started` again) or the clip is stopped (`stopped`). |
| `paused` | The child pressed Pause, the tab became hidden, the browser or something outside the player paused the clip, or the Host called `pauseNarration()`. |
| `resumed` | The child pressed Resume, or activated a word on a paused clip. |
| `ended` | The recorded clip reached its natural end. |
| `stopped` | A playing, paused or blocked clip was ended by the player: a step change, an answer, mute, or removal of the element. |
| `failed` | The clip failed to load or `play()` was rejected for a reason other than blocked autoplay. |

What is not reported:

- Browser speech. Starting, ending or failing speech emits nothing, and neither does stopping it.
- The block itself. A clip blocked by the browser (`NotAllowedError`) sends no `failed` and no `paused`; the player shows its Play control instead. The `started` sent earlier stands until Play or `stopped`.
- The player's own pause, stop or replacement of a clip. Its `AbortError` is never reported as `failed`.
- A change while no clip is loaded, such as `stop` when idle.

The detail names the step the line was started for. A `stopped` event that is caused by a step change names the step that was narrated, not the new one.

React hosts use the `onNarration` prop, which receives the same `{ sessionId, nodeId, state }` object (`NarrationEventDetail`). The `NarrationState` type is exported from `src/element/index.ts`.

### What Hosts can rely on

- If the browser blocks autoplay, the player shows its own Play control and keeps the text and the Next or choice action visible. It tries again only when the child activates Play.
- A clip that fails is silent (Silent Mode). The text and Next stay visible, the player makes no retry, and it sends `failed`. By default there is no automatic speech fallback for a failed clip. Whether browser speech is offered in an embedded Read to Me Host is open (requirement 7.6) and needs a Host and Guardian decision. A line that has no clip at all is spoken by browser speech, which `mp-narration` does not report.
- A hidden tab, or a pause the player did not ask for, behaves as Pause. Resume is offered and nothing resumes the clip when the tab becomes visible again.
- The same rules apply to a correct answer's explanation clip: a blocked one offers Play and keeps Next usable, and a failed one stays silent with its text. Neither is spoken instead, and neither is retried by itself.
- A scene video that fails to load or play is replaced by the scene picture and a readable notice. The scene text, Next, the choices and Skip video stay usable, and the player does not try the video again. There is no Retry control for a failed clip or video. A video loads only its metadata until it is played.
- When the player stops a clip, a video leaves the page or the element is removed, the player releases the media source so the download stops.
- The player submits `continue` for auto-advance only when a recorded clip ends on the last line of a scene that has `autoAdvance` and a `continue` interaction, and narration is on. Speech finishing never advances a scene.

### Host-owned music

With `music="host"` the Host owns its music, and the player makes no sound of its own for it. Duck the music on `started` and `resumed`. Restore it on `paused`, `ended`, `stopped` and `failed`. Because `started` comes before the browser allows playback, a blocked clip leaves the music ducked until the child presses Play or the player stops the clip, which now sends `stopped`.

The element observes the `music` attribute, but it does not read the value. `music="self"` is not implemented, and the element plays no music. A scene's music profile is only reported in `mp-node-enter`.

Speech is not reported, so music is not ducked for it. A Host that allows speech should duck on its own signal.

## Acceptance levels

Read to Me work is described at one of four levels. A claim at one level is not a claim at the next.

- **(a) Spec merged.** The pilot spec is merged (PR #44).
- **(b) Player implementation complete.** The tasks in the spec's `tasks.md` are done and their tests pass. This is not host integration and it is not pilot acceptance.
- **(c) Host integration.** Baton 9cca1e9d maps approved audio and timing into Steps, stops sending those scenes to the classic Blazor renderer, and wires `pauseNarration()` and `mp-narration`.
- **(d) Signed-in pilot acceptance.** The product acceptance checks pass on an approved uploaded bundle in the target environment, on desktop and mobile. This is owned outside this repository.

Passing tests do not show that the audio sounds right. A person confirms audible quality on real devices.
