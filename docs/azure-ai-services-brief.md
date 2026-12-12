# Brief: Azure AI Content Safety, Translator, Text to Speech and Bot Service for the Player lane

> **Status: recommendations only.** Every outcome below (adopt, defer, reject) is a recommendation for the `mystira-workspace` owners named in each section. **None is an approved integration**, and nothing here starts work in either repository. **All prices are provisional** until they are checked in the [Azure Pricing Calculator](https://azure.microsoft.com/pricing/calculator/). The official pricing pages render their rates by script, so the figures below come from secondary sources.

Baton task c4b0568b. Written 2026-12-02 as an options assessment. It is separate from PR #48, which merged as `96102a1` (Player audio spec, spec level (a)). This document adds no Player implementation, schema, content or configuration.

Sources:
- Player `dev` at `96102a1`.
- `mystira-workspace` `origin/dev` at `ca4e0bd`, read with `git grep` and `git show` only.
- Microsoft documentation, read on 2026-12-02 and linked inline. Content from these pages was rephrased for compliance with licensing restrictions.

Held as separate, open gates and not affected by this brief:
- Yolandi's real-device run on #64 is runtime acceptance for the Player.
- The audible-quality review.
- Signed-in Host integration (pilot level d).
- `media.video_audio` and `stop_sound_effects` remain **proposals** for the Story team, not approved schema changes.

## The boundary that decides most of this

- **The Player never calls these services.** Its hard limit allows calls to the Mystira player API and Mystira Identity only (`.kiro/steering/product.md`). It holds no moderation, translation or generation logic.
- **The Player is not where child data and consent are handled.** Two things need keeping apart:
  - *What its events send:* `mp-narration` carries `{ sessionId, nodeId, state }` only, and the audio events carry no text, URL, timing or profile data (player-audio requirement 11.3).
  - *What it receives from the Engine:* session data. That includes `profileId`, `playerId` and `sessionId`, and also a `displayName` on every `SessionPlayer`, on a guest `PlayerSeat` and on a `Profile` (`src/engine/types.ts` lines 3 to 5).

  The Player only displays that data. It sends none of it to any of the services below, and it never uses a `childId`.
- **Every service below therefore belongs to `mystira-workspace`.** That covers authoring, review, publishing and the runtime AI features. The Player's part is the contract it consumes: approved text, approved media URLs, approved timing, and a safe state when something is withheld or fails.

## Summary

| Service | Responsible repo | Player change | Recommendation (not approved) |
|---|---|---|---|
| AI Content Safety | `mystira-workspace` (Guardian policy; server-side checks in the API and the story pipeline) | None. A withheld item reaches the Player as an Engine error or a different next node. | **Adopt in the workspace** as the primary automated screen, with human review behind it. **Reject** any Player-side use. |
| Translator | `mystira-workspace` (editorial and publishing) | None. The Player keeps consuming approved localized text. | **Defer.** Consider it only as a draft step before human editorial review. Never use it for runtime translation of child-facing text. |
| Text to Speech | `mystira-workspace` (synthesis, voice approval, storage, import) | None. The Player plays approved clip URLs with approved timing, as `dev` does now. | **Adopt in the workspace** for producing recorded clips at authoring time with prebuilt voices. **Reject** custom or personal voices built from children's voices. |
| AI Bot Service | `mystira-workspace` (the dormant Teams bot) | None. | **Reject** for the Player. No concrete bot or channel requirement exists for children, and a bot adds nothing to the Player and Host design. |

## 1. Azure AI Content Safety

**What exists today.**
- The workspace filters AI narrator and suggest-choice output through `ContentSafetyWordlist`. It is a 32-term whole-word substitution (`AiGameController.cs` lines 145 and 353; backlog line 504).
- The Guardian gotchas file says outright that this is a backstop, not moderation. It says real moderation, meaning Azure AI Content Safety plus human review, is separate work (`docs/agents/gotchas/guardian.md` lines 807 to 819).
- ADR 0087 assigns "Content Moderation" to `gpt-4.1-nano`.
- No `Azure.AI.ContentSafety` package reference exists in the workspace.

**Proposed contract.**
- **Story content:** the workspace screens story text and images before Guardian review and before publishing. Only content that passes reaches a published bundle, so the Player's Step contract is unchanged.
- **Runtime AI text** (narrator, suggest-choice, the planned two-way voice): the API screens output before returning it, and a block should become a **safe fallback node** that the child can continue from. An Engine error alone does not guarantee that:
  - The Player shows an error as a `role="alert"` message and reports `mp-error` (`src/player/Player.tsx` lines 243, 298, 504 and 613).
  - If `startSession` fails, there is no Step to show and no in-player retry control.
  - If `respond` fails, the alert appears over the current scene.

  Recovering from an error therefore needs either the fallback node or a separately designed Host recovery path. That design is the workspace's, through the Engine.
- No new Player field is proposed. One is worth adding only if a designed "withheld" state is ever needed, and it would go through the Engine interface.

**Child data and consent.**
- Send only the content being checked. Do not send `profileId`, `accountId`, names or session data.
- Microsoft states that detection does not store the input text or images, except for customer blocklists, and does not use inputs to train its models ([Data, privacy, and security for Content Safety](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/content-safety/data-privacy)).
- Checking text a child typed or spoke, as in the two-way voice PRD, needs the parent notice, data controls and retention rules that PRD lists under VC-9. That is a Guardian decision in the workspace.

**Region and language.**
- Calling the API directly: text and image harm analysis is **not** offered in `southafricanorth`. Only content provenance detection is. The nearest regions with text analysis are `uaenorth` and the European regions (`westeurope`, `swedencentral`, `francecentral`, `uksouth` and others).
- Foundry guardrails on model deployments do run in `southafricanorth`.
- Source: [Region availability and service limits](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/region-availability), updated 2026-11-30.
- The harm classifiers are trained and tested on English, German and six other languages. **Afrikaans is not in that set**, and Microsoft warns that quality may vary outside it. Afrikaans content therefore needs human review, not just the classifier.
- Text is limited to 10,000 characters per call, so split longer input.

**Likely cost (provisional, confirm in the Azure Pricing Calculator).**
- Free tier: 5,000 text records and 5,000 images per month. A text record is up to 1,000 characters, so a 7,500-character input counts as 8 records ([pricing](https://azure.microsoft.com/en-us/pricing/details/content-safety/)).
- Standard: the official page loads its rates with a script, so I could not read them. A third-party reading of that page on 2026-11-17 gives $0.38 per 1,000 text records ([promptinjectioncost.com](https://promptinjectioncost.com/)). The 2023 launch price was $0.75 ([Microsoft Tech Community](https://techcommunity.microsoft.com/blog/azure-ai-foundry-blog/introducing-azure-ai-content-safety-helping-organizations-to-maintain-safe-onlin/3825744)). Confirm in the Azure pricing calculator before budgeting.
- Scale: Fire Door has about 5,800 spoken characters per locale (84 lines, 35 tasks, a few narrator descriptions). Screening it scene by scene takes about 120 records, well inside the free tier.

**Recommendation for the workspace owners (not approved).**
- **Adopt in the workspace** as the automated screen ahead of human review, for story content and for runtime AI output.
- **Reject** Player-side use.
- Decide the region before building, because South Africa North can't run direct text analysis.

## 2. Azure Translator

**What exists today.**
- The workspace has no Translator integration. "Translator" appears only as a contributor role enum.
- ADR 0087 assigns "Translation" to `gpt-4o`.
- The Player's Afrikaans and German texts are authored files (`content/manor/fire-door.af.preview.json`, `fire-door.de.second-language.json`). The German ones are still awaiting review (Baton 3b55274d).

**Proposed contract.**
- Translator output is a **draft for an editor**, never content shown to a child.
- Approved translations are published through the existing localized-content route. The Player keeps reading approved text and, where present, approved audio for that text.
- Runtime translation of child-facing text is ruled out: it would bypass editorial review, and the Player can't call the service anyway.

**Child data and consent.**
- Story text only, so no child data is involved.
- Microsoft says Text Translation v3 is "no trace" on every pricing tier: submitted text is not saved ([Migrate to V3](https://learn.microsoft.com/en-us/azure/ai-services/translator/text-translation/how-to/migrate-to-v3)). Document translation stores data temporarily and hard-deletes it after processing ([Data, privacy, and security for Translator](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/translator/data-privacy-security)).

**Region and language.**
- Afrikaans (`af`) is supported for cloud text and document translation, Custom Translator, language detection and the dictionary. It is **not** supported for the newer LLM translation option. German is fully supported ([Language support](https://learn.microsoft.com/en-us/azure/ai-services/translator/language-support)).
- The Translator resource is non-regional ([pricing FAQ](https://azure.microsoft.com/en-us/pricing/details/translator/)). If the processing location matters, check the regional and geography endpoint options before adopting. I did not verify them here.

**Likely cost (provisional, confirm in the Azure Pricing Calculator).**
- Free tier: 2 million characters per month.
- Standard text translation: the official page renders its rates by script. A Microsoft Q&A answer from September 2025 prices 35,000 characters at $0.35, which is $10 per million ([Q&A](https://learn.microsoft.com/en-us/answers/questions/5551059/i-want-to-know-costing-information-for-azure-ai-tr)).
- Custom Translator training is $10 per million characters, capped at $300 per training run (pricing page).
- Scale: one Fire Door locale is about 5,800 characters, roughly $0.06 at list price, or free within the monthly allowance.

**Recommendation for the workspace owners (not approved).**
- **Defer.** The cost is trivial, and the real cost is editorial review, which Translator doesn't remove.
- Revisit it in the workspace when a second language goes beyond a pilot. When that happens, compare it with the current `gpt-4o` route on Afrikaans quality, with a human reviewer judging.
- No Player work in either case.

## 3. Azure Text to Speech

**What exists today.**
- On the Player side, recorded clips come from voice manifests, and browser `speechSynthesis` reads lines that have no clip. On `dev`, a failed clip stays silent with its text (`speechFallback` is off). The Read to Me pilot (level b) handles gestures, pause and resume, interruption, highlighting and approved timing.
- On the workspace side, ADR 0087 lists Azure OpenAI `tts` and `tts-hd` as deployed, but still marks "Audio Narration" as a gap.
- The Read to Me PRD and technical spec say browser speech can't earn the approved-recording marker, and that every clip a child hears needs approval first (ADR 0041).

**Proposed contract.**
- The workspace synthesizes clips **at authoring time** with prebuilt neural voices. The synthesis runs reviewed story text through SSML, and per-word timing comes from the `WordBoundary` event.
- A person reviews each clip, then it is stored and published. Its URL goes into the Step as the line's `audioUrl`, and its timing into `wordTimings` under the pilot's approved-timing rule.
- Nothing changes in the Player. It already plays approved URLs, re-validates timing against the displayed text, gates on a gesture, and pauses and resumes the same element.
- Open dependencies, already documented in the merged audio spec's change request:
  - The upload import path does not carry `lines[].audio` or `task.audio` yet, so per-line clips have no verified route from uploaded YAML to the Player.
  - Scene-level `media.audio` with `narration_timestamps` is in the authoring schema today.
- Runtime synthesis per child is out of scope. It conflicts with ADR 0041's approval rule.

**Child data and consent.**
- Story text only. Microsoft states that real-time synthesis with prebuilt voices stores neither the input text nor the output audio. The batch (Long Audio) API stores its scripts and output in Azure storage until you delete them ([Data, privacy, and security for text to speech](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/text-to-speech/data-privacy-security)).
- **Custom neural voice and personal voice process biometric voice data and need recorded consent from the speaker. Never build either from a child's voice.** An adult voice actor for a character voice is a separate decision with its own consent and rights.
- The same Microsoft page notes that some jurisdictions require disclosing that a voice is synthetic. Whether and where Mystira discloses it (for example in the parent-facing notes) is a product and Guardian decision.

**Region and language.**
- `southafricanorth` supports neural TTS, the batch synthesis API and custom voice deployment. It does not support custom voice training, HD voices or personal voice ([Speech regions](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/regions)). Speech stores and processes data in the resource's region.
- Afrikaans has two prebuilt standard voices, `af-ZA-AdriNeural` (female) and `af-ZA-WillemNeural` (male). Neither supports phonemes or a custom lexicon, so you can't correct a mispronounced Afrikaans word in SSML. Expect manual review and occasional rewording.
- German (`de-DE`) has many voices, including HD voices.
- Source: [Language and voice support](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts).
- With only two Afrikaans voices, giving each character a recognisable voice (a product principle) will depend on pitch and rate settings, or on recordings by actors.

**Likely cost (provisional, confirm in the Azure Pricing Calculator).**
- Free tier: 0.5 million characters per month for neural TTS ([Speech pricing](https://azure.microsoft.com/en-us/pricing/details/speech/)).
- Standard: the official page renders its rates by script. Third-party comparisons from November 2026 give $15 per million characters for prebuilt neural voices, and $7.50 per million at a commitment tier ([bland.ai](https://www.bland.ai/blog/azure-text-to-speech-vs-amazon-polly)). Confirm in the calculator.
- Scale: one Fire Door locale is about 5,800 characters, under $0.10 per full synthesis pass at list price. That is free within the allowance, even after several revision passes in English and Afrikaans.

**Recommendation for the workspace owners (not approved).**
- **Adopt in the workspace** for producing recorded narration with prebuilt voices at authoring time. Human review and approval come before publishing, and no Player change is needed.
- **Reject** custom and personal voices built from children's voices.
- **Defer** choosing between Azure Speech and the deployed Azure OpenAI `tts` until an Afrikaans listening test. That listening test is part of the separate audible-quality gate.

## 4. Azure AI Bot Service

**What exists today.**
- `Mystira.Infrastructure.Teams` is a Teams bot, dormant since January 2026 by design (owner: Hans). Its Azure Bot resources are at count 0. It references `Microsoft.Bot.Builder.Integration.AspNet.Core` 4.23.1.
- The ops docs describe a multi-platform chat bot plan covering Discord, Teams and WhatsApp through Azure Communication Services.
- Nothing in the Player, its PRDs or the pilot specs needs a bot or a chat channel. The two-way voice PRD is an in-app, story-scoped exchange, not a bot channel.

**Assessment.**
- Bot Service handles channel connectivity (Teams, Web Chat, Direct Line). The Player is an embedded renderer whose Host owns the session, so a bot adds no layer the current design lacks.
- A child-facing chat channel would bring off-platform contact and consent risks that the two-way voice PRD's safety tests are meant to prevent.
- The Bot Framework SDK is retired. Microsoft stopped servicing its support tickets on 2025-12-31, and it is no longer updated. Microsoft points new work to the Microsoft 365 Agents SDK ([Bot Framework SDK documentation](https://learn.microsoft.com/en-us/azure/bot-service/index-bf-sdk?view=azure-bot-service-4.0); [migration guidance](https://learn.microsoft.com/en-us/microsoft-365/agents-sdk/bf-migration-guidance)). Reviving the dormant Teams bot on its current SDK would therefore be unsupported. That is a workspace concern for its owner, not a Player one.
- Cost, for completeness (provisional): standard channels are free, and premium channels such as Direct Line cost $0.50 per 1,000 messages ([pricing](https://azure.microsoft.com/en-us/pricing/details/bot-services)).

**Recommendation for the workspace owners (not approved).**
- **Reject** for the Player.
- Separately, flag the SDK status to the Teams bot owner (Hans) as a workspace item.

## Handoffs (for the workspace owners to accept or decline)

- **Guardian (moderation and child data).** Decide whether Azure AI Content Safety becomes the automated screen for story content and runtime AI text, with human review behind it. Two inputs bear on that decision:
  - Direct text and image analysis isn't offered in `southafricanorth`. Choose `uaenorth`, an EU region, or Foundry guardrails on model deployments.
  - Afrikaans is outside the classifiers' trained-and-tested languages, so Afrikaans content needs human review.

  Also decide the consent and retention rules before any child-entered text or speech is screened (two-way voice PRD, VC-9). The existing `ContentSafetyWordlist` stays a backstop either way.
- **Story media (narration and translation).**
  - Decide whether to produce recorded narration with Azure Speech prebuilt voices at authoring time, with per-word timing and human approval before publishing. Afrikaans has `af-ZA-AdriNeural` and `af-ZA-WillemNeural`, without phoneme or lexicon control.
  - Compare Azure Speech with the deployed Azure OpenAI `tts` in an Afrikaans listening test, which belongs to the audible-quality gate.
  - Keep Translator deferred, as an editorial draft tool at most.
  - The import path for `lines[].audio` and `task.audio` is still open.
  - `media.video_audio` and `stop_sound_effects` remain proposals awaiting your decision.
- **Hans (dormant Teams bot).** `Mystira.Infrastructure.Teams` references `Microsoft.Bot.Builder.Integration.AspNet.Core` 4.23.1. Microsoft stopped servicing Bot Framework SDK support tickets on 2025-12-31 and no longer updates the SDK. It points new work to the Microsoft 365 Agents SDK. If the Teams bot is revived, plan that migration rather than reviving it on the retired SDK. Nothing in the Player needs the bot.

## What this brief does not change

- It approves no integration and adds no Player implementation, schema, content or configuration.
- PR #48 merged as `96102a1`. That closes spec level (a) for the Player audio spec only. Nothing in it is implemented, deployed or accepted on a device.
- #64 stays open until every applicable real-device check passes.
- The audible-quality review and signed-in host integration (level d) remain separate, open gates.
- `media.video_audio` and `stop_sound_effects` remain proposals for the Story team, not approved schema changes.
- Every outcome above is a recommendation for the `mystira-workspace` owners: Guardian for moderation, the Story and editorial owners for translation and TTS, and Hans for the Teams bot. None is a decision taken in this repository.
