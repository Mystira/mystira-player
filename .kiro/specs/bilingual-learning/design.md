# Design Document

## Overview

The first English/Afrikaans comparison slice exists in the Mummy's Party demo. The demo supplies an optional language pair lookup to `Player`; `LanguageExplorer` renders the comparison and its static replays. Mummy's Party builds the lookup from authored content and an exact-clip timing manifest. The [task 0 contract review](contract-review.md) inventories the first-piece clips. The versioned host record is implemented, but this is not educator acceptance. The Engine still owns the current Step and progression; the learning layer observes its scene and line and cannot submit an Answer.

The layer is optional presentation. Story dialogue and safety prompts stay available when it is closed, muted, missing or invalid. Afrikaans and German demo material is provisional and unreviewed by the relevant speakers and educators.

## Architecture

The data path for the reusable design is:

```text
authored language resources -> host or Engine presentation adapter
                           -> optional pair for current Step and line
                           -> comparison, phrase, readalong controls
story Answer and transition -> Engine only
```

Host data is the first reusable source. A later Story YAML representation would be mapped into the same record by an adapter. No Engine method, `Answer` variant or story transition is added.

Only one audio owner plays at a time. Starting a comparison replay stops scene narration; closing the panel or moving to another line or scene cancels playback and clears the highlight. Replay never calls `Engine.answer` or `Engine.next`. Mute and failed playback preserve readable text and normal navigation. Opening video stays outside pair lookup until paired clips and timing have their own verified mapping.

### Layer layout

Keep story dialogue and interaction controls in their existing places. Place the optional comparison control below the scene/dialogue area, with two language-labelled replay cards. Expanding a curated phrase gives one connection at a time using a visible connection symbol, text label and focus treatment. Do not draw arrows over artwork or target regions. On narrow screens, stack the language cards and keep the story's Next/choice controls reachable without scrolling through a long exercise.

## Components and Interfaces

### Presentation contract

The frozen technical version 1 presentation record is keyed by scene ID and line index. It contains each locale's exact displayed text and static clip identity, curated phrase spans with a shared connection ID, and optional timing data tied to the clip. Validate lengths, span boundaries, uniqueness and resource references at import. At render, compare the record with the active Step text and clip identity; a mismatch suppresses the relevant layer. The host may supply records without depending on the Mummy's Party fixture code. Breaking contract changes require a new version.

`Player` reads the validated optional record and renders the learning controls. Only `Engine.respond` can submit an answer or advance the story.

### Second-language selector

The Player shows a "Second language" selector (Afrikaans interface: "Tweede taal") whenever the host supplies presentation data and the scene has no video. It defaults to None and lists None plus the languages other than the story language from English, Afrikaans and German. The choice persists for the browser session under the sessionStorage key `mp:second-language`. The host sets the starting value through the `secondLanguage` Player prop, the `second-language` attribute on `<mystira-player>` (any value other than `en`, `af` or `de` means none), or `?second=` in the demo shell. A comparison appears only when the chosen language exists on the current pair.

### Timing and readalong

Use recorded clip time as the source for readalong. A timing record binds the scene, line, locale, exact text and clip identity; highlight only while the corresponding clip is active. Generic dialogue reads validated host timing from the active pair, updates from `HTMLAudioElement.currentTime`, and clears on pause, stop, mute and line change. Validate monotonic non-overlapping ranges inside clip duration where duration is known.

Ordinary recorded dialogue also uses the Step line's `wordTimings`. Each timed word is mapped, in order, to its exact offset in the line text. A missing or out-of-order word, or backwards timing, rejects the whole line.

The runtime clip-fit check suppresses any highlight whose last word ends more than 100 ms after the playing clip's duration, or before half of it. When the duration is unknown, the host's verified flag stands. The comparison replay uses the same check.

The existing `narration_timestamps` authoring field is schema validated but remains outside this host record; its current shape lacks explicit clip identity and an audible-verification flag. Video remains separate. The product owner accepted the four exact Mummy pilot timing records for a provisional demo, so readalong is enabled for those clips only. Audible word-boundary and educator review remain open before expanding coverage or claiming teaching acceptance.

### Sound and spelling

Sound it out plays host-supplied grapheme-group clips in order, a separate blend clip, then the whole-word clip. Spell plays letter-name clips independently. Both use an age-scoped host record and the same stop/mute lifecycle as comparison replay. The Mummy fixture enables the provisional `binne` set for demo; an Afrikaans-speaking educator has not approved it. Sentence building still requires authored cards, accepted order and explanation. These optional exercises do not change the Engine's fire-safety check state.

A clip that fails to load or play shows the status "This sound is not available right now." (Afrikaans: "Hierdie klank is nie nou beskikbaar nie.") and resets the control. The tools appear wherever the Afrikaans line is shown: inside the comparison panel when Afrikaans is being compared, and below the dialogue when Afrikaans is the story language and no second language is chosen. They are not shown when German is the second language.

### German as a second language

German is an optional, additive `de: { text, clipUrl? }` entry inside the version 1 record, with no version bump. Without a clip, German is spoken with the browser's de-DE speech voice. When the device has no speech voice, the replay button is disabled and the panel says "No German voice on this device." A German comparison shows no English-Afrikaans phrase links and no Afrikaans word tools.

The Mummy's Party demo carries provisional German text for all 20 comparable first-piece lines in `content/manor/fire-door.de.second-language.json`. The text is attached to a pair only while its stored English still exactly matches the line. This is unreviewed demo material, not approved teaching content.

## Data Models

The frozen version 1 record, as recorded in [contract-review.md](contract-review.md), plus the optional German entry:

```ts
type BilingualPresentationV1 = {
  version: 1;
  pairs: Array<{
    sceneId: string;
    lineIndex: number; // displayed Step line, zero based
    en: { text: string; clipUrl: string };
    af: { text: string; clipUrl: string };
    de?: { text: string; clipUrl?: string }; // optional, additive, no version bump
    links?: Array<{ id: string; en: { start: number; end: number; text: string }; af: { start: number; end: number; text: string } }>;
    timing?: Partial<Record<'en' | 'af' | 'de', {
      clipUrl: string;
      verified: boolean;
      words: Array<{ start: number; end: number; text: string; startMs: number; endMs: number }>;
    }>>;
    soundSpelling?: Array<{
      id: string;
      word: { start: number; end: number; text: string }; // Afrikaans span
      reviewed: boolean;
      ageGroups: AgeGroupId[];
      sound?: { groups: Array<{ text: string; clipUrl: string }>; blendClipUrl: string; wordClipUrl: string };
      spell?: Array<{ letter: string; clipUrl: string }>;
    }>;
  }>;
};
```

Validation rules:

- `(sceneId, lineIndex)` and link IDs are unique. Text is nonblank. Clip URLs are usable HTTP(S) or relative URLs. Spans are in-range UTF-16 offsets and exact source substrings. Time ranges are ordered and non-overlapping.
- The validator cannot prove that host clip files exist or that word bounds fit the audio duration; hosts must verify both.
- A timing entry is eligible only after the host marks that exact clip `verified: true`. Absent or unverified timing renders text without a moving highlight.
- At render time, the current scene ID, displayed line index, active locale text and the active Step line's clip URL must match the corresponding locale record. Both clip URLs must pass validation before comparison shows.
- The `soundSpelling` extension requires `reviewed: true`, an exact Afrikaans word span, allowed age groups, and separate sound-group, blend, whole-word and letter-name clip URLs. Invalid or incomplete actions are omitted without suppressing comparison.
- A German entry is validated on its own. Invalid German is dropped alone and never removes the English/Afrikaans pair. A German clip must differ from the English and Afrikaans clips.
- The host normalizes authored description audio to displayed line index 0 before lookup. Guide prompts remain separate.
- The `reviewed` and `verified` flags are host assertions, not proof of an external educator decision.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Exact-match gating

For any Presentation_Record, Step scene ID, line index, displayed text, active clip URL, story language and second-language selection, the comparison is shown if and only if the scene has no opening video, the selection is not None and differs from the story language, the pair for that scene and line has a valid entry for the selected language, and the record for the displayed language matches the displayed text and active clip identity; otherwise ordinary playback is unchanged.

**Validates: Requirements 1.1, 1.2, 1.7, 8.2, 8.3**

### Property 2: Learning layer never changes the story

For any sequence of learning-layer actions (open, close, replay, phrase selection, sound tools, second-language choice, sentence building), the Engine receives no answer and no transition that the same story actions without the learning layer would not produce.

**Validates: Requirements 5.3, 6.6, 7.1**

### Property 3: Word timing mapping and rejection

For any line text and list of timed words, if every timed word occurs in the text in order with non-decreasing times, the mapped offsets are exact substrings of the text in the same order; otherwise the whole line's timing is rejected and no highlight is produced.

**Validates: Requirements 3.6, 3.7**

### Property 4: Clip-fit check

For any timing record and known clip duration, the clip-fit check rejects the timing if and only if the last word ends more than 100 ms after the duration or before half of the duration; for an unknown duration the check accepts timing that is otherwise valid. Timing that is absent, not marked `verified`, bound to a different clip or text, or rejected by Property 3 is also suppressed, independently of the clip-fit check.

**Validates: Requirements 3.1, 3.2, 3.8, 3.9, 3.10**

### Property 5: Presentation record validation

For any generated Presentation_Record, an invalid pair, link or sound/spelling action is omitted without removing valid siblings, and an invalid German entry is dropped without removing its English/Afrikaans pair.

**Validates: Requirements 2.1, 4.4, 6.5, 9.2, 9.3**

### Property 6: Second-language options and host values

For any story language and any host starting value, the selector lists None plus exactly the languages from English, Afrikaans and German other than the story language, and a starting value outside `en`, `af`, `de` yields none.

**Validates: Requirements 8.2, 8.3, 8.5, 8.6, 8.7**

### Property 7: Comparison requires the chosen language

For any pair and chosen second language, a comparison appears only if the chosen language exists on that pair, and a German comparison shows no phrase links and no Afrikaans word tools.

**Validates: Requirements 4.9, 8.8, 9.6**

### Property 8: Demo German attachment

For any demo line and stored English text, German text is attached to the pair if and only if the stored English text exactly matches the line.

**Validates: Requirements 9.7**

## Error Handling

- A missing or mismatched pair suppresses the comparison and leaves playback intact.
- A missing, mismatched or unverified timing record, a rejected `wordTimings` line, or a failed clip-fit check renders readable text with no moving highlight.
- A failed Sound it out or Spell clip shows "This sound is not available right now." (Afrikaans: "Hierdie klank is nie nou beskikbaar nie.") and resets the control.
- An invalid German entry is dropped alone. With no German voice on the device, the German replay is disabled and the panel says "No German voice on this device."
- A `second-language` attribute value other than `en`, `af` or `de` means none.
- An unsupported locale, invalid resource or failed audio play leaves the scene and story controls usable.
- Mute and failed playback preserve readable text and normal navigation.

## Testing Strategy

Tests cover pure validation and playback lifecycle; a browser pass checks both child paths, desktop and narrow layouts, keyboard, mute and reduced motion. Task 0 first records current demo evidence and gets product, Afrikaans-speaker and educator decisions on phrases and pronunciation. Implementation tasks then establish the reusable contract, extend verified readalong, and add reviewed exercises one layer at a time.

Property-based tests apply to the pure logic: exact-match gating, word-timing mapping, the clip-fit check, record validation, selector options and German attachment (Properties 1 and 3 to 8). No property-testing library is installed yet; when one is added (for example fast-check), run at least 100 iterations per property, one test per property, tagged `Feature: bilingual-learning, Property N: <text>`. Property 2 is checked with component tests against a recording Engine double.

Example-based tests cover UI rendering, audio cleanup, keyboard and narrow-screen operation, mute, reduced motion, the status messages and the headless browser pass. UI layout is not property-tested.

Report implementation, pedagogical review and host acceptance separately, and report German separately from Afrikaans. Audible German playback has not been verified: the only browser check was headless with no German voice installed, where German replay is correctly disabled; German speech is covered only by unit tests and has not been heard.
