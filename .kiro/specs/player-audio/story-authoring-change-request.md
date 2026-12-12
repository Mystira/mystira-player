# Story authoring change request: audio in Fire Door
To: the Mystira Story team, through Jurie, for review before any implementation.
From: the Player audio spec draft (`.kiro/specs/player-audio`). Status: DRAFT. Nothing here changes a schema or a content file. Decided by Jurie on 2026-12-02: the two fields in section 3, `media.video_audio` and the scene-level `stop_sound_effects`, go to you as **proposals**. Neither is approved for a schema or YAML change. Please do not add either to the schema, its copies or any story file until you have decided on them.
No Story authoring brief on audio was found. The nearest documents are `.agents/traces/trace-2026-11-28-story-authoring-priority.md` and `.agents/traces/2026-11-28-dev-story-authoring-friction.md` in `mystira-workspace` at b8dae83. They set Story's priorities and describe authoring friction, and say nothing about video or music classification. This request is therefore new guidance, not a change to an existing brief.
## 1. What Fire Door authors must classify or supply now
These need no schema change and can be answered in a note beside the story file.
1. **Each of the two videos** (`opening_video.mp4`, `end_video.mp4`): is its sound `silent`, or is it `baked_audio` holding speech, music or effects (any mix)? If it holds speech, in which language? The answer becomes its `media.video_audio` value once section 3 is agreed. Both files have an audio track (a `soun` track, AAC, about 320 kbit/s), but nobody has said what is in it.
2. **The opening video's captions.** The Afrikaans preview keeps the English sound with Afrikaans text. Confirm that is the intent, and supply the caption text for each language shown.
3. **Narration for scenes.** Fire Door has no `media.audio`. Recorded lines come from a Player demo manifest, not the YAML. Say whether any scene should use a scene recording (`media.audio`) instead of per-line clips.
4. **The smoke alarm.** The narrator line "BEEP! BEEP! BEEP!" in scenes `zoe_s3_07`, `max_s3_11` and `q3` is read by browser speech today. Supply an alarm sound to replace it, and say whether the text should stay as a caption.
5. **Intended music and effects per scene.** Which scenes want music (profile, continuity, ducking), which want an effect, which are meant to be silent, whether any effect should loop, and in which scene each loop should end.
6. **The closing video length.** The notes say about 16 seconds. The file measures 12.46 seconds, and so does the opening video. Confirm both are the intended cuts.
7. **File size.** The videos are 24.0 MB and 22.7 MB. Say whether a smaller encode is acceptable for phones.
## 2. What the current YAML can already represent
From `schema/story-schema-2.1.json` (the Player mirror) and the Mystira authoring schema (`apps/admin/ui/src/schemas/story-schema.json`):
- `scenes[].media.audio`: one scene recording, a string or `null`. The Player uses it only when a scene has no `lines`.
- `scenes[].lines[].audio` and `scenes[].task.audio`: a clip per line and per task, strings or `null`. These exist only in the Player's 2.1 YAML, which the Player reads directly. For Player YAML, an alarm sound can be supplied today as the `audio` of the narrator "BEEP!" line. Story uploads cannot use either field yet: the admin authoring schema has neither, and no upload import path for `lines` or `task` was found (see "Import path gaps" below). Both need schema and import support first.
- `scenes[].music`: `profile`, `continuity`, and optional `priority`, `transition_hint`, `energy`, `ducking`. A story-level `music_palette.tracks_by_profile` lists candidate tracks. The Player only passes the profile to the Host.
- `scenes[].sound_effects[]`: `track`, `energy`, `loopable`, all required in the Mystira schema. The Player ignores it. In the Mystira App a looping effect carries on through every later scene that omits `sound_effects` or gives an empty list (the two are the same case), and stops only when a later scene lists other effects without it, or when play ends (`SceneAudioOrchestrator.cs` lines 190, 191, 205 to 218, 268, 328 to 348). One-shots fade out over 1.5 s at the next scene (lines 193 to 199).
- `scenes[].narration_timestamps` and `media.timestamps`: word timing for a scene recording.
Explicit `null` is not valid for `music` or (in the Mystira schema) `sound_effects`; omit them.
## 3. What waits for a schema or import change
Both proposals below are additive. Owners: the Story team for the schema and its copies, and Host for the import path, the App API mapping, the adapter and the PWA behaviour. The Player only reads a field once it is in the synced Player mirror, and the embedded Player plays no scene effect. Full rules, file lists and line citations are in `design.md` under "Data Models".
**3.1 Video sound classification, `media.video_audio` (PROPOSAL, Open decision O1, needs your decision; not approved for implementation).** Today `media.video` is a string or `null` and nothing says what its sound holds. Mystira ADR 0039 and 0040 (both Accepted) spell the YAML directive `track_mode` with the values `silent` and `baked_audio` (ADR 0039 line 34; ADR 0040 line 42), but at b8dae83 neither is in the schema or code, and neither names speech, music or effects or a language. Recommended, as an optional sibling of `media.video`:
```yaml
media:
  video: assets/opening_video.mp4   # stays a string
  video_audio:                      # optional; absent or null = unclassified
    track_mode: baked_audio         # silent | baked_audio, as in ADR 0039 and 0040
    contains: [speech]              # non-empty subset of speech | music | effects
    speech_language: en             # BCP 47 tag
```
- **Rules.** Closed object. `track_mode` is required when the object is present. `contains` is required, non-empty and unique for `baked_audio`, and forbidden for `silent`. `speech_language` is required when `contains` has `speech` and forbidden otherwise. `video_audio` is valid only when `media.video` is a non-null string, and is not added to `media`'s required keys.
- **Default for older stories.** Absent means unclassified. The Player then treats the video as possibly holding speech: it starts no other voice and asks the Host to pause or duck music. ADR 0039's silent default is for generated clips and is not applied to existing stories, because both Fire Door videos have an audio track.
- **Malformed values.** Authoring validation reports them. Every runtime consumer treats a malformed object as absent as a whole and never stops a scene.
- **Why a sibling and not the ADR 0040 object form of `media.video`.** The sibling keeps `media.video` a string, so no existing story, parser, DTO or mirror changes type. ADR 0040 itself lists the string-or-object union as a cost (line 69) and keeps the string as the canonical output, writing `TrackMode` onto the produced asset (line 52). A finished story still needs a field that says what the produced file holds. If the ADR 0040 directive ships, its write-back could fill the sibling too.
- **Import path (Host).** `MediaReferencesParser` and `SceneParser` read the field; the domain `MediaReferences`, `MediaReferencesRequest`, `ScenarioParser`, `ScenarioMapper`, `ScenarioContentMapper` and `ScenarioContentSceneMediaReferences` carry it to the App API response; the PWA `ScenarioApiClient.ReadMedia` and `SceneMedia` read it; `LegacySceneAdapter` puts it on the Player Step. The schema copies are `apps/admin/ui/src/schemas/story-schema.json`, the two story-generator copies ADR 0040 line 54 names, and `ScenarioSchemaDefinitions.cs`.
- **Migration.** None required. Fire Door's two videos get classified once you answer section 1, item 1.
**3.2 Explicit loop stop, `stop_sound_effects` (PROPOSAL, Open decision O5, needs your decision; not approved for implementation).** Current carry-forward stays exactly as it is for every existing story: a scene that omits `sound_effects`, or gives an empty list, leaves running loops playing. No authored way to end a loop exists today. A list holding only an empty-track entry would stop loops and play nothing, judging by the code (not run); please do not use that as a stop. Recommended, as an optional scene field:
```yaml
stop_sound_effects: all            # or a list of track ids: [rain_loop]
```
- **Rules and default.** `all`, or a non-empty list of unique, non-empty track ids. Absent means no stop, so every existing story keeps its meaning. A malformed value is ignored as a whole, and the scene's `sound_effects` is then handled exactly as it would be without the field.
- **Effect.** On scene entry the Host fades the named loops, or all loops, over 1.5 s, the fade it already uses. This applies even when the same scene omits `sound_effects` or gives an empty list: carry-forward keeps every loop except the ones a valid `stop_sound_effects` names.
- **Precedence.** If a scene both lists a track as looping in `sound_effects` and names it in `stop_sound_effects`, the loop keeps playing. A validator warning would help here.
- **Always stopped, whatever is authored.** Loops stop on exit, unmount, session end, story end and mute. One-shots keep their 1.5 s fade at the next scene.
- **Alternative.** `action: play | stop` on a `sound_effects` item, defaulting to `play`. Not recommended: every item requires `track`, `energy` and `loopable`, so a stop item must carry two meaningless values, and today's parser ignores unknown item keys, so a Host not yet updated would play the effect the author meant to stop.
**Import path gaps found by reading the code.**
- The Core path carries `music`, `music_url`, `sound_effects`, `music_palette` and narration timing from YAML to the request DTO, the response and the PWA model (`SceneParser.cs`, `ScenarioParser.cs`, `ScenarioContentMapper.cs`, `ScenarioContentResponse.cs`).
- The Story Generator `ScenarioFactory.cs` maps media only. `YamlScenario.ToDomainModel()` drops `Music` and `SoundEffects`.
- `lines`, `task` and `auto_advance` appear in no parser, mapper, contract or authoring file searched, and not in the admin authoring schema. Per-line audio therefore has no verified route from uploaded YAML to the Player. Not read: the API endpoint and persistence between DTO and response.
**Questions for Story** (full list with owners in `design.md`):
- Do you accept `media.video_audio` (3.1), or prefer the ADR 0040 object form of `media.video` or another place?
- Do you accept `stop_sound_effects` (3.2), or prefer the `action` item field? An empty `sound_effects` list carries loops forward exactly as an omitted one does (`SceneAudioOrchestrator.cs` lines 190, 191 and 268), and 3.2 keeps that.
- How should a line be marked as a sound cue so it is never read by browser speech, and a scene as silent on purpose?
