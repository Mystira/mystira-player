# Spec 8 task 0: bilingual demo and contract review

Status: technical inventory from 28 November 2026; version 1 host presentation contract frozen on 29 November 2026. The Afrikaans teaching copy, phrase meaning, pronunciation, timing and age fit remain **demo content pending Afrikaans-speaker and educator review**. This note is not pedagogical acceptance.

## Current first-piece paths

The source of the playable story is `content/manor/fire-door.story.yaml`. `opening_video` precedes the first lesson piece for both profiles. Zoe (`demo_zoe`, `hunt_alone`) follows `spot_table`, `spot_table_after`, `spot_corner`, `spot_corner_after`, `spot_backdoor`, `spot_backdoor_after`, `spot_lights`, `spot_lights_after`, `zoe_s1_02`. Max (`demo_max`, `help_the_mummy`) follows `max_s1_01` through `max_s1_05`, with the four `_after` scenes between them. The existing Engine test starts both profiles and reaches the end of each path; the Afrikaans overlay retains the IDs and answer keys but limits its preview to the opening and first piece. A local browser pass reproduced the opening, first-piece comparison and progression for Zoe and Max in both languages.

The English and Afrikaans voice manifests each have 28 entries for this piece: 20 dialogue or description entries and 8 guide prompts. All 28 keys are unique in each manifest, every key has one corresponding entry in the other language, and all 56 clip references resolve under `public/mummys-party/audio` (some guide references reuse the same file). The guide prompts (`lineIndex = -2`) are played as task audio but do not open the comparison panel. Description audio (`-1`) maps to displayed line 0 when a scene has no authored `lines`. `opening_video` has no static language pair: the video keeps its original audio and the Afrikaans preview supplies translated text. These counts are source and focused-test evidence, not a visual or pedagogical pass.

| Scene | Manifest line | Speaker | English clip | Afrikaans clip | Timing pilot |
| --- | ---: | --- | --- | --- | --- |
| spot_table | -2 | guide | guide-bf0991fb7964f8cdb37f.mp3 | guide-5bfda999b3111c97a84e.mp3 | |
| spot_table | 0 | ghost | ghost-26df728149aeefe0c617.mp3 | ghost-84cdf7fba2370d8f3b71.mp3 | both |
| spot_table_after | 0 | ghost | ghost-5fc025d58db05551977a.mp3 | ghost-b9f660e27701b739caf4.mp3 | |
| spot_corner | -2 | guide | guide-6efb16ede08dcd621064.mp3 | guide-fa55137a20799adfc8ff.mp3 | |
| spot_corner | -1 | ghost | ghost-c0386937270a37dd854f.mp3 | ghost-d98bed64be7e77dcb040.mp3 | |
| spot_corner_after | 0 | ghost | ghost-02ee237743e9daa411d8.mp3 | ghost-428f5b2e2426d6710111.mp3 | |
| spot_backdoor | -2 | guide | guide-7705cc0a9968d5fe7bec.mp3 | guide-a083299f8d521dbfa108.mp3 | |
| spot_backdoor | -1 | ghost | ghost-39c019f57ff73f1689e3.mp3 | ghost-55d90e95b32916380f60.mp3 | |
| spot_backdoor_after | 0 | mummy | mummy-466ef99d6650639e6f9b.mp3 | mummy-b1976b038d5d1810fc33.mp3 | |
| spot_backdoor_after | 1 | ghost | ghost-7005f45a8422aef631fe.mp3 | ghost-d0d938f1b61bc3c8f5d4.mp3 | |
| spot_lights | -2 | guide | guide-9402acd0454877fbb40a.mp3 | guide-cb177316a234643a06b8.mp3 | |
| spot_lights | -1 | ghost | ghost-b38128499319fa92283f.mp3 | ghost-1beeeabfd90d60587bb0.mp3 | |
| spot_lights_after | 0 | ghost | ghost-f271776ba55a11a0ac5e.mp3 | ghost-d9584f5f94bdf2d04dab.mp3 | |
| zoe_s1_02 | 0 | ghost | ghost-8b48646ef2b921f4f133.mp3 | ghost-02fcc2af84ad6c1a6da0.mp3 | |
| max_s1_01 | -2 | guide | guide-7e0b9d3ee64223a1c897.mp3 | guide-788571cca9f2e0c75474.mp3 | |
| max_s1_01 | 0 | ghost | ghost-32dbbda3814593c546f3.mp3 | ghost-1fed553765de4b7636d1.mp3 | both |
| max_s1_01 | 1 | mummy | mummy-d313c91e43232c60b2ef.mp3 | mummy-ac795567545589ef9cde.mp3 | |
| max_s1_01_after | 0 | mummy | mummy-0b541096283cadbac11b.mp3 | mummy-be39b253643cce70e171.mp3 | |
| max_s1_02 | -2 | guide | guide-7e0b9d3ee64223a1c897.mp3 | guide-788571cca9f2e0c75474.mp3 | |
| max_s1_02 | 0 | mummy | mummy-0f103cec5c2804baae44.mp3 | mummy-d969cc4579bca9a6a7d0.mp3 | |
| max_s1_02_after | 0 | mummy | mummy-ae88840d49f7391453d0.mp3 | mummy-3be75f7000b57ac8a7af.mp3 | |
| max_s1_03 | -2 | guide | guide-7e0b9d3ee64223a1c897.mp3 | guide-788571cca9f2e0c75474.mp3 | |
| max_s1_03 | 0 | mummy | mummy-3576a0a7a150a4701c3f.mp3 | mummy-792605d4fd1e79dd64f0.mp3 | |
| max_s1_03_after | 0 | mummy | mummy-2d6f0e52dcd8730e4d36.mp3 | mummy-347cb54a0490e12765e1.mp3 | |
| max_s1_04 | -2 | guide | guide-7e0b9d3ee64223a1c897.mp3 | guide-788571cca9f2e0c75474.mp3 | |
| max_s1_04 | 0 | mummy | mummy-c7db6db2ff79faca2ada.mp3 | mummy-9a13c8596a3793a18df4.mp3 | |
| max_s1_04_after | 0 | mummy | mummy-d42f883e0263a4d14ca4.mp3 | mummy-4ecdf15b918a5ff0c2ce.mp3 | |
| max_s1_05 | 0 | ghost | ghost-397a2ea453766bfdc5b4.mp3 | ghost-d1a5eadc669a05b37dff.mp3 | |

`src/app/mummysPartyTiming.json` has exactly four generated word-timing records: `spot_table:0` and `max_s1_01:0`, each in English and Afrikaans. Each matches its manifest scene, line, text and filename in the current source inventory. The product owner accepted these exact clips for a provisional demo on 29 November. They have **not** been checked against audible playback by an Afrikaans speaker, so this note does not claim pedagogical verification. The other 18 comparable dialogue/description lines have no timing record and stay readable without moving highlights. The five distinct guide utterances (eight uses) are outside comparison and timing. No paired clip exists for the opening video.

Local browser audio metadata confirms all four pilot files load. Their durations and final generated timestamp endpoints match: `spot_table` English 3158 ms, Afrikaans 4320 ms; `max_s1_01` English 2740 ms, Afrikaans 4480 ms. This bounds check does not establish where spoken words begin or end. The demo adapter sets their technical `verified` flags true under the product owner's provisional acceptance; keep broader timing disabled until the exact clips are heard and each word boundary is approved.

## Current coupling and gaps

`App` obtains the lookup from `loadLocalDemo`; that host imports the Mummy's Party story, Afrikaans preview, both voice manifests, timing JSON and curated phrase map. `Player` receives a lookup prop. The element host can supply a versioned presentation record independently. The lookup validates scene ID, displayed line index, exact current text and active `Step` audio URL. A stale or missing active clip suppresses comparison without changing normal playback. The product owner accepted the four exact pilot timing records for provisional demo use on 29 November, so those four now animate readalong; audible word-boundary and educator review remain open. Authored phrase spans distinguish repeated words.

## Task 1 hardening evidence

The lookup tests exercise every voiced English and Afrikaans first-piece line against its active clip URL, reject stale text, wrong or absent clip URLs, and exclude the opening video. Player tests confirm the active Step passes its clip URL into the lookup and that comparison replay does not submit an Engine answer. Language Explorer tests cover the curated phrase link, English-to-Afrikaans replay handoff, mute and unmount cancellation. The final full suite passed with 163 tests; typecheck and both production builds passed.

Playwright opened the local branch at 1280×800 and 390×844. Zoe reached `spot_table_after` through the pumpkin-lantern choice and Next in both languages; Max reached `max_s1_01_after` through the battery-candle choice in both languages. The first-scene comparison opened in all four profile/language combinations; Max's second line also showed the mummy pair. The narrow artwork hotspots had overlapping minimum-size rectangles, so narrow screens now show separate object choices below the scene. Instruction and dialogue cards have a visible gap, long narrow titles wrap, and the desktop choice and comparison panels do not overlap. Keyboard Tab reached Replay English with a 3 px focus outline. Reduced-motion emulation removed the stage animation. Muting stops comparison replay and disables its replay buttons. This is technical browser and component evidence, not audible timing or educator acceptance.

## Frozen technical version 1 presentation contract

Use **host-supplied presentation data first**, mapped into the Player independently of Story YAML 2.1. This preserves the existing content schema and lets a second host prove portability before authoring fields are added. A later Story YAML adapter may emit the same record. No Engine method, `Answer` variant or story transition is added.

```ts
type BilingualPresentationV1 = {
  version: 1;
  pairs: Array<{
    sceneId: string;
    lineIndex: number; // displayed Step line, zero based
    en: { text: string; clipUrl: string };
    af: { text: string; clipUrl: string };
    de?: { text: string; clipUrl?: string }; // optional additive entry, added 2026-11-29 (see below)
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

The host normalizes authored description audio to displayed line index 0 before lookup; guide prompts remain separate. The validator requires unique `(sceneId, lineIndex)` and link IDs, nonblank text, usable HTTP(S) or relative clip URLs, in-range UTF-16 text spans, exact source substrings and ordered non-overlapping time ranges. It cannot prove that host clip files exist or that word bounds fit the audio duration; hosts must verify both. A timing entry is eligible only after the host marks that exact clip `verified: true`; absent or unverified timing renders text without a moving highlight. At render time, the current scene ID, displayed line index, active locale text **and the active `Step` line's clip URL** must match the corresponding locale record. Both clip URLs must pass validation before showing comparison. If any pair check fails, omit the panel and leave ordinary playback intact. If only timing fails, retain the pair but suppress readalong. If a link fails validation, omit that link; never infer an alternative phrase.

`Player` reads the validated optional record and renders learning controls, but only `Engine.respond` can submit an answer or advance the story. Replay stops normal narration, and line, scene, panel close, mute or unmount cancels comparison audio. The presentation adapter does not inspect check answers, emit raw child speech or call a voice service during playback. Version 1 is now frozen as the first reusable **host data** source, with no Story YAML 2.1 change. A later Story YAML adapter must produce this record without moving validation or story progression into the Player. Adding a breaking field or changing exact-match behavior requires a new contract version; optional additive teaching fields may remain in version 1 when invalid data can be ignored independently. The `reviewed` and `verified` flags are host assertions about content and clip timing, not proof of an external educator decision. The bundled provisional demo is identified separately from pedagogically approved content.

## Review decisions still needed

| Decision | Proposed owner | Status |
| --- | --- | --- |
| Phrase meanings and written Afrikaans for the four linked lines | Afrikaans speaker and educator | Pending; demo labels only |
| Four pilot clip/timing alignments and pronunciation | Afrikaans speaker; technical playback check | Product owner accepted the four exact clips for a provisional demo on 2026-11-29; speaker review remains pending in Baton 76c9cbf0 |
| Age fit and whether two replay cards or a sentence toggle work better | Educator and product owner, with child observation | Pending |
| Initial sound/spelling set and isolated sound recordings | Afrikaans-speaking educator | Provisional `binne` demo accepted by product owner on 2026-11-29; educator review remains pending in Baton 76c9cbf0 |
| Initial outcome measures: voluntary replay, comprehension and continuation | Product owner and educator | Pending; no telemetry proposal approved |
| German wording, meaning and age fit for the 20 first-piece lines | German speaker and educator | Pending; separate gate from Baton 76c9cbf0. Unreviewed demo text. Tracked in [Baton 3b55274d](https://baton.celladoresystems.com/tasks/3b55274d-2315-4c9f-bfe3-f74b81bc8550) (open) |
| German playback heard on a real device voice | Technical check on a device with a German speech voice | Pending; the headless browser lists no German voice, so German replay was disabled there with the no-voice note. German speech is covered only by unit tests |

## Version 1 additive entries (29 November 2026)

Two optional additions stay inside version 1 because a host that omits them, or supplies invalid values, sees unchanged behaviour.

- **German (`de`).** An optional `de: { text, clipUrl? }` entry on a pair. Invalid German is dropped alone; it never removes the English/Afrikaans pair. A German clip must differ from both other clips, and German timing follows the same exact-clip and `verified` rules. Without a clip the player uses the browser's `de-DE` speech voice. German comparison has no curated phrase links and no Afrikaans word tools. The Mummy's Party adapter attaches German from `content/manor/fire-door.de.second-language.json` (20 lines) only while each stored English source still matches the line exactly.
- **Step word timings.** For ordinary recorded dialogue the player also reads the Step line's `wordTimings`. This is not a new record field; it uses the existing node schema.

One runtime rule applies to every timing source: a highlight is shown only while the playing clip's duration fits the timing (the last word ends no more than 100 ms after the clip and no earlier than half of it). Timing that does not fit a known clip duration therefore shows readable text without a moving highlight. Timing that is unverified, bound to another clip or text, or invalid is rejected separately, before this check. This is a technical guard and does not replace the audible word-boundary review in Baton 76c9cbf0.

The player shows a **Second language** selector, default None, so comparison is off until the child or host chooses a language. This is presentation only and does not touch the Engine.

Task 2 adds `src/player/bilingualPresentation.ts`, a Mummy's Party adapter in the app, and an independent plain HTML element host that supplies the same record. Focused tests cover exact bilingual clip gating, invalid/duplicate pairs, authored repeated-phrase spans, rejected stale or unverified timing, and ordinary Engine progression when the host replaces the record with an unsupported version. A local browser pass on the built element host showed Compare and the authored phrase highlight, then hid Compare after an invalid record while Next still reached the result. The next content slice should present the current phrase and clip examples to the named reviewers. Neither slice changes the fire-safety answer path.
