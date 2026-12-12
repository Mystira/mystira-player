# Player Specification Map

The core interaction scope is divided into four Kiro specs, matching the product requirements and interaction cut order. Separate Kiro specs cover legacy-story compatibility and third-party scenarios; they do not add interaction families.

| Order | Spec | Owns |
|---|---|---|
| 1 | player-core | App/toolchain, shared node and Engine contracts, continue-only LocalEngine path, scene renderer, Next/Back and shared presentation/audio/theme/demo capabilities. |
| 2 | choices-hotspots | Choice/hotspot schema, rendering and Engine behavior; shared open/practice/check modes and feedback; check confirmation; assessment/research/result flow. |
| 3 | sequence | Sequence schema, Engine contract and renderer; open/practice/check behavior using Spec 2 shared machinery. |
| 4 | inspect | Fictional mock message/page/sign content, inspect schema, Engine contract and renderer; open/practice/check behavior using Spec 2 shared machinery. |

Pattern, keypad and count are the approved post-core product target under [PRD 07](../../docs/prd-07-seven-interactions.md) and [Spec 7](seven-interactions/requirements.md). [Spec 8](bilingual-learning/requirements.md) turns [PRD 08](../../docs/prd-08-bilingual-learning.md) into optional bilingual learning layers that do not add interaction types or change Engine answers. Both plans begin with a task 0 review and contract freeze. The current contest gate remains the four core types, with inspect cuttable under the primary PRD.

## Supporting specs outside the four interaction families

- [Legacy story compatibility](legacy-story-compatibility/requirements.md) covers compatibility with existing Mystira story content.
- [Third-party scenarios](third-party-scenarios/requirements.md) covers portability and host integration.
- [Read to Me pilot](read-to-me-pilot/requirements.md) covers the Player side of the embedded Read to Me pilot: timing compilation, the audio-clock highlight, tap-to-seek, pause and interruptions, silent Next and the host narration interface. Product and approval rules stay in `mystira-workspace`.
- [Player audio](player-audio/requirements.md) (draft, awaiting review) covers every audio layer in a scene: video sound, recorded lines, scene narration, browser speech, music, scene effects and interaction tones, with host ownership and a Story authoring change request.
- [Staged scenes](staged-scenes/requirements.md) (draft, awaiting review) is the Player and Host runtime contract for content staged in Stage Lab: which shot, layer, cast, hotspot and audio fields a `Step` may carry, how each upstream version maps to it, and what the Player does with content it cannot show. Story import, Admin compilation and Release publishing stay with their owners.
- [Shot clock](shot-clock/requirements.md) (reviewed requirements and [design](shot-clock/design.md); S1 approved; not implemented) lets a staged scene cut between its non-interactive shots on time and tell the Host when timed cues fall due, following the narration clip, starting a silent sequence only on Play, and never putting the child under time pressure. Story and the product owner accepted the staged-scenes S1 change; `stage.clock@1` is not reported until it is implemented and tested.

## Cross-spec rules

- Core defines shared node and Engine contracts.
- A node carries at most one interaction.
- Spec 2 introduces shared practice/check behavior; sequence and inspect reuse it.
- The Engine decides correctness and progression; the Player renders and submits stable answers.
- The Player never branches on child identity.
- Each interaction family owns its schema, Engine behavior and renderer.
