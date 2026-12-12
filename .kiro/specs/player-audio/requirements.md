# Requirements Document
## Introduction
This supporting spec defines how the Mystira Player treats every audio source in a scene: video sound, recorded line and task clips, scene narration, permitted browser speech, background music, scene sound effects and interaction tones. It is a DRAFT for review by Jurie. Nothing in it is implemented, verified or accepted by being written, and no task in `tasks.md` starts until Jurie approves it. It changes no source, test, schema, content or config file.
It extends the narration rules of `.kiro/specs/read-to-me-pilot` (its requirements 5 to 8) and does not replace them. Where the two touch, the pilot is authoritative and nothing here proposes changing it; the design explains each point under "Relationship to other specs".
Product rules stay in `mystira-workspace` and are referenced, not copied: authoring and approval, voice rights, age eligibility, and adaptive audio generation (workspace ADR 0041, `docs/architecture/adr/0041-adaptive-audio-track-generation.md`). The Player consumes approved audio and renders it. It holds no personalisation, scoring or generation logic and uses no Mystira internal axis codes.
### Sources and status labels
- Player `dev` at da6cce8fabf4d93af8f5b3e0c596b3504f4ace6d, re-read on 2026-12-02. That commit includes the read-to-me-pilot implementation (PRs #45 to #53, level (b)). The first draft was written against `dev` at 356d6b2 and PR #47 at 82721a5, and every Player fact in `design.md` has been checked again against da6cce8.
- `mystira-workspace` `origin/dev` at b8dae836852aeb55ba2f4cad7944cd3f8eb43a79, read only. On 2026-12-02 the workspace was at 46f51e40876616cb19afbf53e3ab86ae4866149f. No commit between the two touches the files cited here (the admin story schema, ADR 0039 and 0040, `SceneAudioOrchestrator.cs`, `LegacySceneAdapter.cs`, the Read to Me PRD and technical spec), and neither `video_audio` nor `stop_sound_effects` appears in it.
- Status of the two schema proposals (decided 2026-12-02): `media.video_audio` (O1) and `stop_sound_effects` (O5) go to the Story team as proposals. Neither is approved for a schema, mirror or YAML change, and no requirement below that depends on them applies until Story adds the field and the mirror is synced.
- Each requirement title carries a label. **Recommendation** means the draft proposes the behaviour. **Open decision** means a named owner must decide before implementation, and the criteria use WHERE clauses until then. **PROPOSAL** marks anything that needs a change to the Mystira Story schema. No label means "current fact"; none of the requirements below is one. Verified current behaviour is listed separately in `design.md`.
## Glossary
- **Player**: The Mystira Player renderer, as the `<mystira-player>` custom element, the React export and the standalone app.
- **Element**: The `<mystira-player>` custom element.
- **Host**: The application that embeds the Element and supplies the Engine, media URLs, music and its own speech surfaces.
- **Story_Team**: The Mystira Story authors and tooling owners who produce story YAML and media. Requests reach them through Jurie.
- **Guardian_Admin**: The Mystira Guardian review and Admin approval roles in `mystira-workspace`.
- **Foreground_Source**: One of five Player-owned sources of speech: Video_Sound, a recorded line clip, a task clip, a Scene_Clip, or permitted browser speech.
- **Video_Sound**: The audio track of a scene video, played by the video element.
- **Scene_Clip**: The audio at `media.audio` that narrates a scene with no authored `lines` (read-to-me-pilot glossary).
- **Video_Audio_Class**: A statement about a video's audio track, carried by the proposed optional `media.video_audio` object (PROPOSAL, Open decision O1 in `design.md`): `track_mode: silent`, or `track_mode: baked_audio` with a non-empty `contains` set drawn from `speech`, `music`, `effects`, plus a `speech_language` BCP 47 tag when `speech` is in the set. The `track_mode` values are spelled as in workspace ADR 0039 and ADR 0040. Sent to the Story team as a proposal on 2026-12-02. Not approved for a schema or YAML change.
- **Unclassified_Video**: A video with no valid Video_Audio_Class. Every video in current content is one.
- **Silent_Mode**: As defined in read-to-me-pilot: any condition where no recorded clip plays for the current line.
- **Loop_Stop**: The proposed optional scene field `stop_sound_effects` (PROPOSAL, Open decision O5 in `design.md`), with the value `all` or a non-empty list of track ids, that ends running looping Scene_Effects on scene entry. Sent to the Story team as a proposal on 2026-12-02. Not approved for a schema or YAML change.
- **Foreground_Arbiter**: The Player unit that grants at most one Foreground_Source the right to play at a time.
- **Music_Layer**: Background music chosen from a scene's `music` intent. Under `music="host"` the Host owns it.
- **Scene_Effect**: An authored entry of a scene's `sound_effects` list: a track, an energy value and a loopable flag.
- **Interaction_Tone**: A generated Web Audio tone for a tap, a correct choice or a wrong choice.
- **Duck_Target**: The effective gain of the Music_Layer, as a fraction of its gain before ducking, while a Foreground_Source plays.
- **Master_Mute**: The Element's `muted` property.
- **Scene_Boundary**: The moment the Player enters a different node, reported to the Host by `mp-node-enter`.
- **Foreground_State**: One of `started`, `paused`, `resumed`, `ended`, `stopped`, `failed`, as in read-to-me-pilot `Narration_State`.
## Requirements
### Requirement 1: Audio layers and ownership (Recommendation)
**User Story:** As a Host developer, I want each audio layer to have exactly one owner, so that two music systems or two voices never play at once.
#### Acceptance Criteria
1. THE Player SHALL own the Foreground_Sources of the current scene and no other audio layer.
2. WHERE `music="host"` is set, THE Player SHALL create no audio source for the Music_Layer.
3. IF `music="self"` is set and no self-music contract has been approved and built, THEN THE Element SHALL create no audio source for the Music_Layer.
4. THE Player SHALL generate each Interaction_Tone with Web Audio and SHALL not take any Interaction_Tone from a Scene_Effect or an audio file.
5. WHERE the Element is embedded, THE Player SHALL not request, preload or play any Scene_Effect.
6. THE Player SHALL make no network request for audio or video other than for URLs the Host or LocalEngine supplied in a Step.
### Requirement 2: Video audio classification and the unclassified default (Recommendation; the `media.video_audio` field is a PROPOSAL routed to the Story_Team for the schema and the Host for the import path, Open decision O1)
**User Story:** As a Story_Team author, I want to say what a video's sound contains, so that the Player neither speaks over it nor mutes speech the child needs.
#### Acceptance Criteria
1. THE Player SHALL treat a video whose `media.video_audio` is absent or `null`, or which has no valid Video_Audio_Class, as an Unclassified_Video.
2. WHILE an Unclassified_Video plays with sound, THE Player SHALL treat its Video_Sound as possible speech and SHALL start no other Foreground_Source.
3. WHILE a video classified `track_mode: baked_audio` with `speech` in `contains` plays with sound, THE Player SHALL start no other Foreground_Source.
4. WHERE a video is classified `track_mode: silent`, THE Player SHALL permit separate narration under requirement 4.
5. IF a Video_Audio_Class breaks any rule of the PROPOSAL O1 shape in `design.md` (an unknown key, a missing `track_mode`, a `contains` that is missing, empty or repeated under `baked_audio` or present under `silent`, or a `speech_language` that is missing when `contains` has `speech`, present when it does not, or not shaped as a BCP 47 tag), THEN THE Player SHALL treat the whole Video_Audio_Class as absent and SHALL keep the scene playable.
6. THE Compiler SHALL read a Video_Audio_Class only from a field present in the synced `schema/story-schema-2.1.json` and SHALL add no YAML field of its own.
7. WHERE a Host adapter supplies a Video_Audio_Class on a Step, THE Player SHALL apply the same rules as acceptance criteria 1 to 5.
8. THE Player SHALL accept only `silent` and `baked_audio` as `track_mode` values, as workspace ADR 0039 and ADR 0040 spell them, and SHALL treat any other value as malformed under acceptance criterion 5.
### Requirement 3: Foreground priority and no duplicate speech (Recommendation)
**User Story:** As a child, I want one voice at a time, so that I can understand what is said.
#### Acceptance Criteria
1. THE Foreground_Arbiter SHALL rank Foreground_Sources from highest to lowest: Video_Sound, a recorded line clip or task clip, a Scene_Clip, permitted browser speech.
2. WHEN a Foreground_Source starts, THE Foreground_Arbiter SHALL stop every lower-ranked source and SHALL not resume it automatically.
3. WHILE a Foreground_Source plays, THE Foreground_Arbiter SHALL refuse to start a lower-ranked source.
4. THE Player SHALL voice one displayed line with at most one Foreground_Source.
5. IF the recorded clip for a line fails, THEN THE Player SHALL leave that line in Silent_Mode with its text shown, as read-to-me-pilot requirement 8.3 states, and SHALL start no other Foreground_Source for it. Whether browser speech may ever replace a failed clip is not decided here; it belongs to Open decision O3.
6. WHILE an Unclassified_Video, or a video classified `track_mode: baked_audio` with `speech` in `contains`, is shown, THE Player SHALL start no separate line narration and no browser speech for that scene; a video classified `track_mode: silent` follows requirement 4.
7. WHEN the Host calls `pauseForegroundAudio()`, THE Player SHALL pause every Foreground_Source and SHALL not resume any automatically.
8. THE Player SHALL leave the decision whether browser speech is offered in an embedded Host to read-to-me-pilot requirement 7.6 and SHALL make none here.
### Requirement 4: Silent video with separate narration (Recommendation)
**User Story:** As a Story_Team author, I want a silent video to play while the scene is read aloud, so that the picture and the voice belong together.
#### Acceptance Criteria
1. WHERE a video is classified `track_mode: silent` and the scene has a Scene_Clip or recorded line clips, THE Player SHALL play the video muted and the narration after one user gesture.
2. WHEN narration is paused or resumed, THE Player SHALL pause or resume the muted video with it.
3. WHEN a Scene_Clip is replayed, THE Player SHALL restart the muted video from its start.
4. THE Player SHALL not claim frame-accurate synchronisation between a video and narration.
5. WHEN the video reaches its end, THE Player SHALL leave narration playing, and WHEN narration reaches its end, THE Player SHALL leave the video as it is.
6. IF the video fails and narration is available, THEN THE Player SHALL keep narration playing and SHALL show the text.
7. WHERE a video is an Unclassified_Video, THE Player SHALL not play separate narration over it.
8. WHERE scene lines may narrate after an Unclassified_Video ends is an open decision (Player and Story_Team), THE Player SHALL keep the current behaviour of no line narration in a scene that has a video.
### Requirement 5: Host coordination, ducking and events (Recommendation; new names are a PROPOSAL)
**User Story:** As a Host developer, I want clear signals when the Player speaks, so that my music ducks and my own voice waits.
#### Acceptance Criteria
1. WHEN narration changes state, THE Element SHALL dispatch the `mp-narration` event defined in read-to-me-pilot requirement 8.6 and SHALL not change that contract.
2. WHEN Video_Sound or an Element-owned Scene_Effect changes state, THE Element SHALL dispatch a bubbling, composed `mp-foreground-audio` event whose detail is `{ sessionId, nodeId, source, state }`, with `source` as `video` or `effect` and `state` as a Foreground_State.
3. THE Element SHALL carry no text, URL, timing value, language or Video_Audio_Class in an `mp-foreground-audio` detail.
4. THE Element SHALL keep `pauseNarration()` as shipped on `dev` (`docs/element-host.md`, "`pauseNarration()`"): it pauses a playing recorded clip and keeps its position, stops browser speech, stops a playing task clip without starting the line after it, and interrupts other Player-owned audio, and it never starts audio. As a separate PROPOSAL (Open decision O11), THE Element SHALL provide a `pauseForegroundAudio()` method that does everything `pauseNarration()` does and also pauses Video_Sound and any Element-owned Scene_Effect.
5. WHERE `music="host"` is set, THE Host SHALL keep the Music_Layer at or below a Duck_Target of 0.2 from 300 ms after a Foreground_Source reports `started` or `resumed` until that source reports `paused`, `ended`, `stopped` or `failed` and no other Foreground_Source is active.
6. WHERE `music="host"` is set, THE Host SHALL restore the Music_Layer to at least 0.9 of its pre-duck gain within 1000 ms after the last active Foreground_Source ends.
7. WHERE `music="host"` is set, THE Host SHALL track narration and video as separate active sources and SHALL restore music only when neither is active.
8. WHEN the Host starts its own speech surface, THE Host SHALL call `pauseForegroundAudio()` before its speech begins.
9. WHERE the Duck_Target, the 300 ms and the 1000 ms values are open decisions (Host and Story_Team), THE project SHALL treat 0.2, 300 ms and 1000 ms as recommendations to be confirmed by audible review of approved assets.
### Requirement 6: Scene effects, one-shots and loops (Recommendation; carry-forward preserves current Mystira App behaviour; the Loop_Stop field is a PROPOSAL routed to the Story_Team for the schema and the Host for behaviour, Open decision O5)
**User Story:** As a Story_Team author, I want to know exactly when an effect stops, so that an alarm does not carry into a quiet scene.
#### Acceptance Criteria
1. WHEN a Scene_Boundary occurs, THE Player SHALL stop every audio source it owns.
2. WHERE a Scene_Effect is one-shot, THE Host SHALL stop it, with a fade of at most 1.5 s, at the next Scene_Boundary.
3. WHERE a Scene_Effect is looping, THE Host SHALL stop it on exit, on unmount, on session end, on story end and on Master_Mute, whatever the story authors.
4. WHEN a scene that omits `sound_effects`, or gives an empty `sound_effects` list, is entered, THE Host SHALL leave every running looping Scene_Effect playing, except a loop that a valid Loop_Stop on that scene stops under acceptance criterion 5.
5. WHERE the Story contract defines Loop_Stop, WHEN a scene with a valid Loop_Stop is entered, THE Host SHALL fade out each running looping Scene_Effect that Loop_Stop names, or every running looping Scene_Effect for `all`, over at most 1.5 s.
6. WHERE the Story contract defines Loop_Stop, WHEN a scene both lists a track as looping in `sound_effects` and names that track in Loop_Stop, THE Host SHALL keep that loop playing.
7. WHILE a Foreground_Source plays, THE Host SHALL keep any Scene_Effect at or below 0.5 of its normal gain, as a recommendation to be confirmed by audible review.
8. WHERE a recorded clip is authored as a line to stand for an alarm, THE Player SHALL play it as any other line clip.
9. WHERE the means to mark a line as a sound cue that must never be read by browser speech is an open decision (Story_Team and Player), THE Player SHALL make no judgement from the line text.
10. IF a scene's Loop_Stop is neither `all` nor a non-empty list of non-empty track ids, THEN THE Host SHALL ignore the whole Loop_Stop, SHALL still apply that scene's `sound_effects` as it would without a Loop_Stop (including stopping loops a non-empty list does not re-list, and carry-forward for an omitted or empty list), and SHALL keep the scene playable.
### Requirement 7: Pause, resume, replay, scene change, language change, exit, mute and volume (Recommendation)
**User Story:** As a child or helping adult, I want audio to stop and start when I expect it to, so that I am never surprised by sound.
#### Acceptance Criteria
1. WHEN Pause is activated while a recorded clip, task clip or Scene_Clip, or Video_Sound plays, THE Player SHALL keep that source's position and SHALL not start another. Browser speech follows acceptance criterion 11.
2. WHEN Resume is activated, THE Player SHALL continue the same media element of the paused recorded clip or video from the kept position.
3. WHEN Replay is activated, THE Player SHALL stop the active Foreground_Source and play the same line from its start, with one media element for a recorded line, or by speaking it again for a line with no clip.
4. WHEN a Scene_Boundary occurs, THE Player SHALL stop all Foreground_Sources, release their media elements and start nothing from the old scene.
5. WHEN the UI language or the second language changes, THE Player SHALL stop narration, SHALL not restart it automatically and SHALL not restart or change the audio of a playing video.
6. WHEN the Element is removed or the standalone app exits a session, THE Player SHALL stop all audio, speech and video, release their sources and abort their requests.
7. WHEN Master_Mute is turned on, THE Player SHALL stop narration and speech, pause the video and report `stopped` or `paused` to the Host.
8. WHILE Master_Mute is on, THE Player SHALL start no Foreground_Source and no Interaction_Tone.
9. WHEN Master_Mute is turned off, THE Player SHALL start no audio automatically.
10. WHERE a Player volume control is an open decision (Host), THE Element SHALL expose no volume property and the Host SHALL set volume on its own layers.
11. WHILE browser speech plays, WHEN Pause, `pauseNarration()` or `pauseForegroundAudio()` is activated, THE Player SHALL stop the speech rather than pause it, because browser speech cannot be paused and resumed (V17 in `design.md`). It SHALL not resume the speech automatically, and the line can be heard again with Replay.
### Requirement 8: Autoplay, failed assets and retry (Recommendation; follows read-to-me-pilot requirements 8.1, 8.3 and 8.4, which are authoritative)
**User Story:** As a child, I want the story to stay readable when sound will not play, so that I am never stuck.
#### Acceptance Criteria
1. THE Player SHALL start Video_Sound and any Element-owned Scene_Effect only after a user gesture, for every age group. This is a new requirement of this spec, modelled on read-to-me-pilot requirement 8.1, which covers recorded narration and is met on `dev`. Scene_Effects the Host plays are outside the Player. The gesture rule for them goes to Host contract review (Baton 9cca1e9d) and is not set here.
2. IF the browser blocks the start of any Foreground_Source with `NotAllowedError`, THEN THE Player SHALL follow read-to-me-pilot requirement 8.4: not report `failed`, keep the text and the Next or choice action visible, show a Play control, and try playback again only when a user activates that control. On `dev` this Play control is implemented by the narration machine's internal `retry` event and `NarrationPlayer.retry()`, which act only from the `blocked` state. They are Play for a blocked start, not Retry for a failed clip (see acceptance criterion 8 and O10).
3. IF a clip fails or is unauthorized, THEN THE Player SHALL follow read-to-me-pilot requirement 8.3: report `failed`, fall to Silent_Mode for that line and make no retry attempt.
4. IF a video fails to load or play, THEN THE Player SHALL report `failed` for its Video_Sound, make no retry attempt, show a readable notice and the scene text, and keep the Next or choice action and the skip action usable.
5. THE Player SHALL make no automatic retry of any Foreground_Source.
6. IF a Foreground_Source fails, THEN THE Player SHALL not start a source of higher rank in its place.
7. THE Player SHALL show every spoken or sounded line as text so that audio is never the only source of information.
8. WHERE the owner of read-to-me-pilot has amended its requirement 8.3 to allow a user-activated Retry for a failed asset (Open decision O10), THE Player SHALL offer a Retry control for a failed clip or video that requests the same URL once per activation.
### Requirement 9: Mobile loading and cleanup (Recommendation; size limits are an open decision)
**User Story:** As a family on a phone, I want the story to load without waiting on large files, so that sound and picture start when I tap.
#### Acceptance Criteria
1. THE Player SHALL hold at most one narration clip loading at a time.
2. WHEN the Player stops a clip, THE Player SHALL release its source so that the download stops.
3. WHEN a video element is removed, THE Player SHALL release its source so that the download stops.
4. WHILE a video has not been requested to play, THE Player SHALL request no more than its metadata and poster.
5. WHERE a per-file size limit for scene video is an open decision (Story_Team and Guardian_Admin), THE project SHALL record the limit in the Story contract and the Player SHALL enforce none.
6. THE Player SHALL create at most one Web Audio context for Interaction_Tones and SHALL resume it only from a user gesture.
7. THE element bundle SHALL stay under 140 kB gzipped, excluding media, after this work.
### Requirement 10: Bilingual video (Recommendation)
**User Story:** As a learner who picks Afrikaans, I want to know that the opening video is spoken in English, so that I am not told the sound changed when it did not.
#### Acceptance Criteria
1. THE Player SHALL not imply that changing the UI language or the second language changes audio baked into a video.
2. WHERE the language of a video's speech differs from the language of the displayed text, THE Player SHALL show a readable note naming the speech language, in the active UI language.
3. WHILE a video with speech in another language than the displayed text plays, THE Player SHALL start no separate narration in the displayed language.
4. WHILE a scene has a video, THE Player SHALL keep the Second language selector and Compare hidden, as the bilingual-learning spec requires.
5. WHERE the Player has no field naming the content language, THE Player SHALL use the Host-supplied `locale` only for chrome and SHALL not infer the speech language of a video.
6. WHERE a locale-specific video is supplied, THE Engine or Host SHALL choose the URL and THE Player SHALL play the URL it is given.
7. WHERE how the Player learns the content language is an open decision (Player and Host), THE Player SHALL show the note only when a Step supplies both languages.
### Requirement 11: Boundaries and relationship to other specs (Recommendation)
**User Story:** As a maintainer of a public renderer, I want this spec to keep to Player rules, so that no product or personal data enters the repository.
#### Acceptance Criteria
1. THE Player SHALL hold no personalisation, scoring, story-generation or approval rule for audio.
2. THE Player SHALL use only `profileId`, `playerId` and `sessionId` for identifiers and SHALL introduce no `childId`.
3. THE Player SHALL send no text, URL, timing value, profile or answer value in any audio event.
4. THE Player SHALL leave `schema/story-schema-2.1.json` unchanged until the Story_Team has changed the Mystira Story schema and the user asks for the mirror to be synced.
5. THE Player SHALL not copy workspace product rules and SHALL link to them.
6. THE project SHALL apply the acceptance levels of read-to-me-pilot requirement 9 to this spec.
### Requirement 12: Acceptance cases (Recommendation)
**User Story:** As a release owner, I want named, testable cases, so that "audio works" has a measurable meaning.
#### Acceptance Criteria
1. FOR ALL generated sequences of start, pause, resume, stop and failure requests across Foreground_Sources, THE Foreground_Arbiter SHALL have at most one source playing at any time.
2. WHEN a scene is built from any combination of video class, line clips and Scene_Clip, THE Player SHALL plan at most one voice for each displayed line.
3. WHILE a Foreground_Source plays under `music="host"` in the reference Host fixture, THE fixture's music gain SHALL be at or below the Duck_Target from 300 ms after `started`, and the audible intelligibility of the approved assets SHALL be confirmed by a person.
4. WHEN a clip plays, THE Player SHALL show its text in the language of the clip and SHALL show a highlight only for timing that passes read-to-me-pilot requirement 2.
5. WHEN Pause, Resume and Replay are activated in turn on a recorded line or a video, THE Player SHALL use one media element per line and SHALL leave the position as requirements 7.1 to 7.3 state. For browser speech, requirement 7.11 applies instead.
6. WHEN the browser blocks a start, THE Player SHALL meet requirement 8.2.
7. WHEN a clip or video fails, THE Player SHALL meet requirements 8.3 to 8.6, SHALL make no retry attempt and, while read-to-me-pilot requirement 8.3 is unamended, SHALL show no Retry control.
8. WHILE Master_Mute is on, THE Player SHALL meet requirement 7.8, and WHEN a Scene_Boundary occurs, THE Player SHALL have no source from the old scene playing within 100 ms, a tolerance proposed as a recommendation.
