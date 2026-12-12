# Mystira Player: a judge's field guide

*Accompanying context for the Kiroween 2026 entry, 4 December 2026. The [Kiro build log](./kiro-writeup.md) is the chronological record; this page explains the product, the public evidence, and the private work behind its boundary. It is not the Devpost submission.*

## Start with the working product

Open the [live Player](https://dev.player.mystira.app/). Pumpkin Gate runs without an account, a private service, or real child data. Switch between the two invented children, play a lesson, and try its shared check. The separate [`Mummy's Party` preview](https://dev.player.mystira.app/?story=mummys-party) shows a **draft** fire-safety story; it is neither an approved lesson nor evidence of the private publishing path.

The [public GitHub repository](https://github.com/phoenixvc/mystira-player) contains the runnable source, bundled demo content, local setup, tests, and Kiro's versioned [steering, hooks, and specs](../.kiro/). A judge can clone and run this demo without Mystira credentials. The public Player is the entry; the private Story, Stage, Host, and Sluice work below explains how we are building toward a production pipeline.

**Why it matters:** a child should be able to hear, see, and act on a lesson without giving the renderer a real child identity, check-answer keys, or model credentials. The host decides the next `Step` and scores checks; the Player renders it, handles local practice feedback, and reports the action. The local demo Engine supplies Steps from bundled fictional content, so the visible experience is testable even while private release and media services are unfinished.

## How this maps to the judging rubric

The [official rules](https://kiroween.devpost.com/rules) score five criteria equally. This is an evidence map, not a claim that unfinished private work is part of the submitted app.

| Criterion | What to inspect |
| --- | --- |
| **Potential impact** | The no-login demo addresses a real child and grown-up journey: profile choice, narrated story, and a shared check. Check answer keys and scoring stay with the local Engine; practice answer data reaches the Player for immediate feedback. The demo uses invented children and no real child records. See the [PRD](./prd.md) and try both fictional profiles. Educator and real-child acceptance are not claimed. |
| **Technological implementation** | Kiro's [build log](./kiro-writeup.md) shows which steering files, specs, hooks, reviews, and browser checks changed the implementation. The [Step contract work](https://github.com/phoenixvc/mystira-player/pull/73) validates what a host can send; [#81](https://github.com/phoenixvc/mystira-player/pull/81) centralizes region validation. |
| **Design** | Try narration, keyboard and touch targets, the narrow layout, and the Halloween setting. [#47](https://github.com/phoenixvc/mystira-player/pull/47) and [#52](https://github.com/phoenixvc/mystira-player/pull/52) cover Read to Me and browser/accessibility checks; [#82](https://github.com/phoenixvc/mystira-player/pull/82) aligns taps with the painted picture at different aspect ratios. |
| **Innovation / idea** | One public, embeddable Player can render a local demo or a host-supplied Step without importing Story's authoring, rights, or AI decisions. The private teams are testing the exact handoff rather than treating a preview URL as publication authority. |
| **Presentation** | The runnable URL, this short guide, the public PRs, and the planned under-three-minute video give judges an end-to-end path. The final video link and category must be inserted before submission. |

The entry is aimed at **Costume Contest**, as recorded in the [PRD](./prd.md): the spooky presentation serves the interaction, including visible focus, large picture targets, and voices tied to the speaker on screen. Jurie must confirm the final category in Devpost.

## What was built for this entry

Mystira's educational concept and some characters, story text, artwork, audio, and content formats predate Kiroween. The **standalone Player repository and implementation** were created during the contest period, beginning 24 November 2026. The code is Apache-2.0; the [NOTICE](../NOTICE) explains the separate rights in story content, preview media, logo, names, and marks. This distinction is part of the entry's pre-existing-work disclosure.

The public implementation progressed from a renderer and playable demo ([#14](https://github.com/phoenixvc/mystira-player/pull/14), [#28](https://github.com/phoenixvc/mystira-player/pull/28)) to narration and accessibility checks ([#47](https://github.com/phoenixvc/mystira-player/pull/47), [#52](https://github.com/phoenixvc/mystira-player/pull/52)), a stricter host contract and explicit silence ([#73](https://github.com/phoenixvc/mystira-player/pull/73), [#77](https://github.com/phoenixvc/mystira-player/pull/77)), and visual correctness fixes ([#80](https://github.com/phoenixvc/mystira-player/pull/80), [#81](https://github.com/phoenixvc/mystira-player/pull/81), [#82](https://github.com/phoenixvc/mystira-player/pull/82)). On #82, 594 unit tests and seven gate tests passed; the full browser run passed 56 of 57, with one contrast check that also failed intermittently on the base branch and passed alone. Its deployed bundle and a live party-table check confirmed four targets over the painted plate. These are Player checks, not proof of a private release.

A staged-scenes [contract](https://github.com/phoenixvc/mystira-player/pull/71) has merged. The [shot-clock spec](https://github.com/phoenixvc/mystira-player/pull/83) has reviewed requirements and design, but it is a specification only and is not implemented. Untimed staged shots ([#87](https://github.com/phoenixvc/mystira-player/pull/87)) do render now: one picture at a time, advanced by the child or by the narrated line, with answers only on the last picture, and the Player reports them as `stage.shots@1`. Timed staged scenes are still not a Player capability.

## The production boundary we are building toward

```mermaid
flowchart LR
    D["Local demo Engine<br/>fictional bundled content"] --> P["Public Player<br/>renders Step + reports action"]
    S["Story<br/>draft revisions, media versions, rights"] --> T["Stage<br/>shot composition + measured tap bounds"]
    S --> H["Host<br/>Release checks + Step projection"]
    T --> H
    H -->|Approved Step, future path| P
    G["Sluice<br/>private AI gateway, default off"] -.->|Proposed Story generation route| S
```

**Story** owns saved draft revisions and the media registry being built around immutable asset/version/rendition pins. A visual master choice, staff preview permission, child playback rights, and publication approval are separate decisions. The merged draft-write validator (internal #5696) rejects unregistered new or changed media references; its merge alone does not register assets, authorize serving, or publish a lesson.

**Stage** is the creator's scene workspace: ordered shots, cameras, composition, and tap regions measured on a selected camera plate. Its merged tap editor (internal #5695) ties a bound set to the exact plate; changing the master makes the old bounds stale for playback while leaving them visible for staff repair. Its audio/video contract (internal #5699) is a merged **proposal**, not a cue schema or runtime. Story mounting and a signed-in save/reopen acceptance path still need an authorized staff rendition.

**Host** is the release boundary. Its merged field-accounting preview (internal #5667) rejects authored fields it cannot represent instead of silently dropping them. Its draft plate projection (internal #5700) tests one exact camera rendition and current final-shot bounds. Missing rights, stale bounds, or an unavailable rendition must fail closed. No production projection route or playable Fire Door Release exists yet.

**Sluice** is a separate, private model-gateway stream for future Story generation. The Mystira-owned gateway Terraform proposal (internal #5701) is default-off, with no model route enabled. Its gateway test uses a mocked provider; model calls are forbidden during tests. State recovery, identity scope, database readiness, and later exact plans still gate deployment. **The public Player demo makes no Sluice or Bedrock call.** This work demonstrates how we keep a model boundary governable without presenting an unbuilt AI feature as part of the entry.

The real Fire Door YAML and approved source sounds are not a published lesson. Private media custody, authorized lesson-scoped serving, a pinned Release, complete conversion, runtime acceptance, and rights checks still stand between them and child playback.

## A typical agent handoff

This diagram is **illustrative**, assembled from the recorded Stage–Story–Host–Kiro tap-bound work. It is not a claim that one automated transaction completed every step. Baton tracks ownership and decisions; PR comments carry the versioned contract; the human owner retains approval of product scope and activation.

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Product owner
    participant Baton
    participant Stage as Stage agent
    participant Story as Story agent
    participant Kiro as Kiro / Player
    participant Host as Host agent
    participant CI as CI + review
    Owner->>Baton: Record the goal and scope
    Stage->>Baton: Check task; acquire short lease
    Stage->>Story: PR contract: plate pin and measured bounds
    Story-->>Stage: Confirm exact version, stale rule, rights boundary
    Stage->>Baton: Log branch, head, tests, open gates; release lease
    Kiro->>Host: Confirm picture-box coordinates and Step rules
    Host->>Story: Review synthetic projection against saved contract
    Story-->>Host: Approve contract shape; keep serving gate closed
    Host->>CI: Push isolated worktree PR; request exact-head checks
    CI-->>Host: Test and review findings
    Host->>Baton: Record evidence and unresolved activation gates
    Baton-->>Owner: Surface decisions; owner approves each activation separately
```

The method has teeth:

- **Specifications before code.** Kiro keeps product, technology, and structure steering always available; topic-specific rules, hooks, and versioned specs add focused constraints. The [build log](./kiro-writeup.md) says what each actually changed, including hooks that have not yet caught a defect.
- **One owner per change.** Agents check Baton, take a time-limited lease, work in isolated Git worktrees, and leave a branch, commit, tests, and trace at handoff. If Baton is unavailable, the PR and trace preserve the review; the owner reconciles Baton later.
- **Proof at separate gates.** A passing local test, reviewed source, merge, deployment, served bytes, signed-in creator check, and child-facing release are different claims. A green CI summary never substitutes for the test that exercises the changed code.
- **Corrections stay visible.** [#80](https://github.com/phoenixvc/mystira-player/pull/80) replaced a speaker picture only after a browser test was rerun against a clean build; its first attempt had used a stale build. During [#81](https://github.com/phoenixvc/mystira-player/pull/81), Kiro withdrew an incorrect claim that hotspots lacked validation, then kept the change focused on count targets and hub doors. That is the review loop working, not a hidden success story.
- **Human authority stays explicit.** Story rights and publication, Guardian security review, infrastructure applies, and product decisions such as timed shot advance are recorded as separate gates. Agents cannot turn a draft contract into a live route by merging a document.

## Internal milestones and honest limits

The numbers below are **private Mystira PRs**, included as context only. Judges cannot inspect those diffs from the public Player repository. Status was checked on 4 December 2026; source merge is not runtime activation.

| Internal work | Source milestone | What remains |
| --- | --- | --- |
| Story #5666, #5696 | Delivery-v1 validation and draft media-reference validation merged. | Managed media serving, rights decisions, and publication. |
| Stage #5695, #5699 | Tap authoring editor merged; audio/video timing proposal merged. | Story mounting, authorized plate reads, signed-in save/reopen, timing implementation. |
| Host #5667, #5700 | Field-accounting preview merged; exact-plate projection remains draft. | Complete Release, authorized serving, runtime integration, Guardian activation review. |
| Story #5698 | Private registry and rights foundation remains a dormant draft. | Activation and serving require separate review and approval. |
| Sluice #5701 | Default-off gateway infrastructure remains draft. | State recovery, reviewed plans, deployment, and routing decisions. |

## Submission finishing checks

1. Add the final **public YouTube demo** link and keep the video under three minutes, with functioning on-device footage. A clear route is: child/profile and Pumpkin Gate; one narrated interaction and check; the public Kiro spec/test trail; then one sentence separating the private pipeline from the runnable entry.
2. Confirm the Devpost category and disclose the pre-existing Mystira concept and content precisely. The [official rules](https://kiroween.devpost.com/rules) require a newly created project, sufficient Kiro use, a public runnable application, a public GitHub repository and license, and an explanation of incorporated pre-existing work.
3. Recheck the private-work wording before linking this document from the final submission. Do not add private URLs, credentials, unapproved media, or a claim that Fire Door, Sluice, or the Host release path is live.
