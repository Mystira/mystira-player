# Requirements Document

## Introduction

This requirements-first spec turns [PRD 08](../../../docs/prd-08-bilingual-learning.md) into an implementable plan. The first English/Afrikaans comparison slice exists in the Mummy's Party demo, but its teaching content still needs an Afrikaans speaker and educator review. The [design](design.md) describes the reusable boundary and [tasks](tasks.md) begin with task 0, a content and contract review. Future layers below are targets, not shipped claims.

The learning layer is optional presentation. It does not choose a story branch, answer an interaction, score a check, alter a child profile or change an Engine transition. Story dialogue and safety prompts remain available when the layer is closed, muted, missing or invalid.

Requirements 1 to 7 keep the legacy IDs S8-1 to S8-7 in their titles so existing references stay findable. Requirements 8 and 9 (S8-8, S8-9) add second-language selection and an optional German entry.

All Afrikaans and German teaching material in the Mummy's Party demo is provisional demo material. None of it is approved teaching content.

## Glossary

- **Player**: the Mystira Player renderer that shows scenes, dialogue and the optional learning layer.
- **Engine**: the component that owns the current Step, answers and story transitions.
- **Host**: the application or page that embeds the Player and supplies presentation data.
- **Presentation_Record**: the optional, versioned `BilingualPresentationV1` record supplied by the Host, keyed by scene ID and displayed line index.
- **Pair**: one Presentation_Record entry holding the English and Afrikaans text and static clip identity for one displayed line, with optional German, phrase links, timing and sound/spelling data.
- **Comparison_Panel**: the optional panel below the scene that shows the chosen second language beside the story language, each with its own replay control.
- **Phrase_Link**: an authored pair of phrase spans, one per language, that share a connection ID.
- **Readalong**: highlighting of words or phrases in step with an active recorded clip.
- **Clip_Fit_Check**: the runtime check that compares a timing record with the playing clip's duration.
- **Sound_Tools**: the optional **Sound it out** and **Spell** actions for a reviewed Afrikaans word.
- **Second_Language_Selector**: the control labelled "Second language" (Afrikaans: "Tweede taal") that chooses the language shown beside the story language.
- **Story_Language**: the language of the story text the child is currently reading.
- **Demo_Fixture**: the Mummy's Party content and adapter that supply a Presentation_Record for the demo.
- **Reviewer**: an Afrikaans speaker or educator (or, for German, a German speaker or educator) who records a review decision.

## Requirements

### Requirement 1: Trustworthy bilingual pairs (S8-1)

**User Story:** As a child learning two languages, I want the two versions of a line to match exactly, so that what I hear and read in each language is the same line.

#### Acceptance Criteria

1. WHEN a line is shown, THE Player SHALL show a comparison only when the pair has a valid record for the selected second language and the record for the displayed language matches the current scene ID, line index, exact displayed text and static clip identity.
2. IF a Pair is missing or mismatched, THEN THE Player SHALL leave ordinary story playback intact.
3. THE Comparison_Panel SHALL label both languages in visible text and programmatically.
4. THE Comparison_Panel SHALL provide an independent replay control for each clip.
5. WHEN a replay starts, THE Player SHALL stop ordinary narration.
6. WHEN the line, the scene or the panel state changes, THE Player SHALL stop comparison audio.
7. WHILE the opening video has no verified paired recordings, THE Player SHALL show no comparison for the opening video.
8. THE Player SHALL keep existing video captions and audio behavior usable.
9. THE Comparison_Panel SHALL play prebuilt static clips for every entry that has a clip and SHALL make no voice-service request during child-facing playback; requirement 9.4 covers a German entry without a clip, which uses the browser's own speech voice.

### Requirement 2: Curated phrase connections (S8-2)

**User Story:** As a child learning two languages, I want to see which phrases in the two languages mean the same thing, so that I can connect ideas across the languages.

#### Acceptance Criteria

1. THE Player SHALL use only phrase spans and equivalent ideas that a content author has identified in both languages, and SHALL NOT generate a word-for-word alignment.
2. WHEN a phrase is activated, THE Player SHALL identify the connected phrases in text and through an accessible connection label as well as any visual treatment.
3. THE Player SHALL emphasize one phrase connection at a time.
4. THE Player SHALL place phrase controls below the scene, away from characters, choice targets and fire-safety hazards.
5. WHILE phrase controls are shown, THE Player SHALL allow the story to continue.

### Requirement 3: Verified readalong (S8-3)

**User Story:** As a child learning to read, I want the words to light up with the voice, so that I can follow the text as it is spoken.

#### Acceptance Criteria

1. WHEN timing data has been verified against the exact text and recorded clip, THE Player SHALL use its word or phrase timestamps for timed highlighting.
2. IF a timing record is absent, mismatched or unverified, THEN THE Player SHALL render readable text without a moving highlight.
3. WHEN playback is paused, resumed, replayed or muted, or the line or scene changes, THE Player SHALL keep the highlight synchronized with the active audio or clear the highlight.
4. THE Player SHALL admit video dialogue to Readalong only after a separately verified caption and audio timing contract exists.
5. THE Player SHALL visually check the initial Zoe and Max pilot in both languages before timing expands to remaining recorded clips or generic dialogue.
6. WHERE a Step line of ordinary recorded dialogue carries `wordTimings`, THE Player SHALL map each timed word, in order, to its exact offset in the line text for Readalong.
7. IF a timed word is missing from the line text, appears out of order, or has backwards timing, THEN THE Player SHALL reject the whole line's timing and render the text without a moving highlight.
8. WHEN the last timed word ends more than 100 ms after the playing clip's duration, or before half of that duration, THE Clip_Fit_Check SHALL suppress the highlight.
9. WHILE the playing clip's duration is unknown, THE Player SHALL rely on the Host's verified flag for the timing record.
10. THE Player SHALL apply the same Clip_Fit_Check to comparison replay as to ordinary dialogue.

### Requirement 4: Reviewed sound and spelling (S8-4)

**User Story:** As a child learning Afrikaans, I want to hear a word broken into sounds and spelled out, so that I can connect the sounds to the letters.

#### Acceptance Criteria

1. WHERE a reviewed Afrikaans word is offered, THE Sound_Tools SHALL provide a **Sound it out** action that plays reviewed sound groups and sound clips in blend order and then a whole-word replay.
2. WHERE a reviewed Afrikaans word is offered, THE Sound_Tools SHALL provide a separate **Spell** action that plays reviewed letter names.
3. THE Player SHALL use only reviewed recorded clips for Sound_Tools, and SHALL NOT infer phonemes by slicing whole-word audio or synthesize isolated sounds during playback.
4. IF reviewed assets are missing, THEN THE Player SHALL hide the action or show plain text, and SHALL NOT play a guessed pronunciation.
5. THE Player SHALL enable the first content set for a child-facing demo only as provisional demo material accepted by the product owner on 2026-11-29, and SHALL NOT describe it as approved teaching content until an Afrikaans-speaking educator has approved the content set and its age presentation.
6. IF a Sound_Tools clip fails to load or play, THEN THE Player SHALL show the status "This sound is not available right now." (Afrikaans: "Hierdie klank is nie nou beskikbaar nie.") and reset the control.
7. WHERE Afrikaans is being compared, THE Player SHALL show the Sound_Tools inside the Comparison_Panel.
8. WHILE Afrikaans is the Story_Language and no second language is chosen, THE Player SHALL show the Sound_Tools below the dialogue.
9. WHILE German is the chosen second language, THE Player SHALL hide the Sound_Tools.

### Requirement 5: Optional sentence building (S8-5)

**User Story:** As an older child learning Afrikaans, I want to put phrase cards into Afrikaans sentence order, so that I can practise how the sentence is built.

#### Acceptance Criteria

1. WHERE an age-reviewed older-child path offers sentence building, THE Player SHALL let the child reorder authored phrase cards into Afrikaans sentence order, show an authored solution and explanation, and replay the completed sentence.
2. THE Player SHALL let the child skip the sentence-building exercise.
3. THE sentence-building exercise SHALL NOT affect the fire-safety check, normal story progress or Engine answer submission.

### Requirement 6: Host contract and accessibility (S8-6)

**User Story:** As a host developer and as a child using any input method, I want the learning layer to arrive through a documented contract and work with touch, pointer and keyboard, so that any host can offer it and every child can use it.

#### Acceptance Criteria

1. THE Player SHALL receive optional language pairs, phrase links, timing and sound/spelling data through a documented presentation contract.
2. THE Player SHALL NOT require the Demo_Fixture at runtime.
3. THE Player SHALL show the story as the default view, with comparison and one selected phrase as the maximum simultaneous learning layers.
4. THE learning controls SHALL work with touch, pointer and keyboard, show focus, respect reduced motion, and communicate state without color or sound alone.
5. IF a locale is unsupported, a resource is invalid or audio play fails, THEN THE Player SHALL leave the scene and story controls usable.
6. THE Player SHALL emit no raw child speech, phonetic attempt or answer telemetry from learning actions.

### Requirement 7: Acceptance (S8-7)

**User Story:** As a product owner, I want acceptance evidence recorded layer by layer, so that release notes claim only what has been verified.

#### Acceptance Criteria

1. WHEN Zoe and Max each complete the first lesson piece with the panel opened and closed, independent language replays and a phrase link, THE Player SHALL leave the Engine transition and answer unchanged.
2. THE test suite SHALL cover exact-match gating, stale or missing clip and timing data, audio cleanup, keyboard and narrow-screen operation, mute and reduced motion.
3. THE visual review SHALL cover overlap with dialogue and interaction controls.
4. THE project SHALL record a speaker and educator review of the Afrikaans teaching content before describing it as pedagogically accepted.
5. THE release notes SHALL distinguish the current comparison demo from the timed readalong, sound/spelling and sentence-building coverage actually verified.
6. THE acceptance record SHALL report German separately from Afrikaans.
7. THE release notes SHALL NOT describe German material or the Afrikaans demo material as approved teaching content.

### Requirement 8: Second-language selection (S8-8)

**User Story:** As a child or grown-up, I want to choose which second language appears beside the story, so that the comparison shows the language I want to learn.

#### Acceptance Criteria

1. WHILE the Host supplies presentation data and the scene has no video and is not a check, THE Player SHALL show the Second_Language_Selector labelled "Second language" (Afrikaans interface: "Tweede taal").
2. THE Second_Language_Selector SHALL default to None.
3. THE Second_Language_Selector SHALL list None plus the languages other than the Story_Language from English, Afrikaans and German.
4. WHEN the child chooses a second language, THE Player SHALL keep that choice for the browser session under the sessionStorage key `mp:second-language`.
5. WHERE the Host sets the `secondLanguage` Player prop, THE Player SHALL use that value as the starting second language, and an explicit value (including none) SHALL take precedence over a stored choice when the player starts.
6. WHERE the Host sets the `second-language` attribute on `<mystira-player>`, THE Player SHALL use that value as the starting second language, and SHALL treat any value other than `en`, `af` or `de` as none.
7. WHERE the demo shell URL carries `?second=`, THE demo shell SHALL use that value as the starting second language.
8. WHEN a second language is chosen, THE Player SHALL show a comparison only if the chosen language exists on the current Pair.
9. WHERE the Host supplies no starting second language, THE Player SHALL restore the child's choice from this browser session, and SHALL otherwise start at None.

### Requirement 9: German as an optional second language (S8-9)

**User Story:** As a child or grown-up who wants German, I want to compare the story with German text and voice, so that I can learn German phrases alongside the story.

#### Acceptance Criteria

1. THE Presentation_Record SHALL accept an optional, additive `de: { text, clipUrl? }` entry on a Pair within version 1, without a version change.
2. IF a German entry is invalid, THEN THE Player SHALL drop the German entry alone and keep the English and Afrikaans Pair.
3. IF a German clip is the same as the English clip or the Afrikaans clip, THEN THE Player SHALL treat the German entry as invalid.
4. WHERE a German entry has no clip, THE Player SHALL speak the German text with the browser's de-DE speech voice.
5. IF the device lists no speech voice for German, THEN THE Comparison_Panel SHALL disable the German replay button and show "No German voice on this device.", and SHALL re-check when the browser reports its voice list has changed.
6. WHILE German is the chosen second language, THE Comparison_Panel SHALL show no English-Afrikaans phrase links and no Afrikaans word tools.
7. THE Demo_Fixture SHALL carry provisional German text for the 20 comparable first-piece lines in `content/manor/fire-door.de.second-language.json`, and SHALL attach the German text to a Pair only while the Pair's stored English text exactly matches the line.
8. THE German demo text SHALL be marked as unreviewed demo material in its data file (`status` field) and in the host documentation, and a German speaker and educator review SHALL be required before the text is described as accepted.
9. THE German review gate SHALL be recorded separately from the Afrikaans speaker and educator gate tracked in Baton 76c9cbf0.
10. THE acceptance record SHALL state that audible German playback has not been verified, because the only browser check was headless with no German voice installed, where German replay is correctly disabled; German speech is covered only by unit tests.
