# Requirements Document

## Introduction

Spec 7 (seven interaction coverage) adds pattern, keypad and count to the four interaction families in Specs 1–4. It follows [PRD 07](../../../docs/prd-07-seven-interactions.md). Spec 2 owns shared modes, feedback, check confirmation, research and answer submission, and Spec 7 reuses those contracts. Specs 5 and 6 separately own legacy playback and portable embedding.

The three new types are a post-core product target. Jurie targeted keypad for the Kiroween fire-safety lesson on 2026-11-28, with a separately authored core-interaction fallback; keypad is not a submission blocker. Pattern and count remain after the contest minimum. Stretch interaction types are never started before the core four pass their tests, and no new type is enabled before all four core gates and its own acceptance gate pass.

The [design](design.md) places these requirements in the existing Engine and Player contracts. The [task plan](tasks.md) begins with task 0: review current core acceptance evidence and freeze the first new type's authored and runtime contract. A target in this spec is not a claim that the current build supports it.

Legacy requirement IDs (S7-1 to S7-6) appear in parentheses in each requirement title.

## Glossary

- **Player**: The Mystira player that renders scenes and interactions and reports what the child did.
- **Engine**: The component that supplies display order and progression and judges checks. The Player never makes these decisions.
- **Step**: The Engine's output containing one node and at most one interaction.
- **Core_Interactions**: The four interaction families from Specs 1–4: choices, hotspots, sequence and inspect.
- **New_Types**: The three interaction types this spec adds: pattern, keypad and count.
- **Pattern**: An interaction where the child repeats a demonstrated sequence of pads.
- **Keypad**: An interaction where the child enters a bounded digit string.
- **Count**: An interaction where the child selects candidate scene regions.
- **Open_Mode**: Mode in which any answer moves on.
- **Practice_Mode**: Mode in which the player gives feedback on each try, using the shared feedback ladder and reveal.
- **Check_Mode**: Mode in which the child confirms an answer and the Engine judges it.
- **Shared_Modes**: The Open_Mode, Practice_Mode and Check_Mode behavior owned by Spec 2.
- **Story_YAML**: Mystira story YAML, schema version 2.1.
- **Capability_Config**: The `interactions.enabled` setting that enables each interaction type separately.
- **Unsupported_Outcome**: The shared `unsupported` result returned for unknown or disabled content.
- **Host**: An application that embeds the Player.
- **Private_Check_Value**: A check answer, expected value or reference held only by the Engine.
- **Stimulus**: Content displayed to the child as part of the question, such as a pattern demonstration.

## Requirements

### Requirement 1: Versioned content and capability contract (S7-1)

**User Story:** As a content author, I want each new interaction type defined in the story format and enabled separately, so that existing stories keep working and unsupported content fails visibly.

#### Acceptance Criteria

1. THE Story_YAML, JSON Schema and Zod schema SHALL define each New_Type with stable IDs, bounded values and descriptive validation errors.
2. THE Player SHALL accept existing valid Story_YAML 2.1 as valid.
3. THE node union and the Answer union SHALL represent each New_Type.
4. IF a New_Type is disabled, THEN THE Player SHALL return the Unsupported_Outcome without fallback or silent auto-advance.
5. THE Capability_Config SHALL enable each New_Type separately.
6. THE Player SHALL report its supported types to a Host.
7. THE Player SHALL enable no New_Type before all four Core_Interactions pass their acceptance gates and the New_Type passes its own acceptance gate.

### Requirement 2: Pattern (S7-2)

**User Story:** As a child, I want to repeat a pattern of pads that I see and optionally hear, so that I can answer by remembering a sequence.

#### Acceptance Criteria

1. THE Pattern SHALL present three or four pads, each with a stable ID, a visible label and a visual state.
2. WHERE a tone is provided, THE Pattern SHALL play the tone as a supplement to the visual cue.
3. THE Pattern SHALL present a prompt demonstration of three to five pad steps with a replay control.
4. THE Pattern SHALL let the child enter a sequence, remove the last step and explicitly submit.
5. WHILE audio is muted or unavailable, THE Pattern SHALL preserve the full task.
6. WHILE reduced motion is active, THE Pattern SHALL preserve distinct shown, selected and completed states.
7. WHILE in Practice_Mode, THE Pattern MAY use a transformed local expected sequence under the shared feedback and reveal contract.
8. WHILE in Check_Mode, THE Engine SHALL judge the submitted sequence.
9. WHILE in Check_Mode, THE Player SHALL carry no private expected-sequence field on the rendered Step.
10. WHEN the demonstration is itself the sequence to repeat, THE documentation and tests SHALL treat it as a visible question Stimulus and distinguish it from a Private_Check_Value field.

### Requirement 3: Keypad (S7-3)

**User Story:** As a child, I want to type a short number on a keypad, so that I can answer a question that needs digits.

#### Acceptance Criteria

1. THE Keypad SHALL accept digits only, with a content-defined maximum length within a bounded schema range, Backspace and Clear controls, and an explicit Done control.
2. THE Player SHALL open no `tel:` link, perform no navigation, call no device API and request no contacts from the Keypad.
3. WHERE a "Call" label is shown, THE Keypad SHALL treat the label as fictional task copy.
4. WHERE content requests a practice reference, THE Keypad MAY display the reference in Practice_Mode.
5. WHILE in Check_Mode, THE Player SHALL include no reference and no Private_Check_Value in the rendered Step.
6. WHEN a submission is made in Open_Mode or Check_Mode, THE Engine SHALL judge the submission.
7. WHILE in Practice_Mode, THE Keypad SHALL use Spec 2's local feedback and SHALL log no raw digits as analytics.

### Requirement 4: Count (S7-4)

**User Story:** As a child, I want to tap the things I can find in a picture and tell the player when I am done, so that I can answer a counting question without the picture giving away the answer.

#### Acceptance Criteria

1. THE Count SHALL supply bounded candidate scene regions with stable IDs and an authored prompt identifying the kind of thing to find.
2. THE Count SHALL encode no correctness in the public names or visual treatment of candidate regions.
3. THE Count SHALL let the child select and deselect candidates, show a neutral selection tally and explicitly submit the selected IDs.
4. WHILE in Check_Mode, THE Count SHALL reveal nothing about whether a selected item is correct on selection alone.
5. WHILE in Practice_Mode, THE Count MAY receive transformed local correct IDs for shared feedback and reveal.
6. WHILE in Check_Mode, THE Engine SHALL own check correctness and THE Player SHALL carry no correct IDs on the rendered Step.
7. THE Count SHALL make regions operable by touch and keyboard, with accessible names and focus treatment, without making the answer visually obvious.

### Requirement 5: Shared mode and lifecycle behavior (S7-5)

**User Story:** As a child, I want every interaction type to behave the same way in each mode, so that nothing is submitted or lost by accident.

#### Acceptance Criteria

1. THE Player SHALL give each New_Type Spec 2's Open_Mode, Practice_Mode and Check_Mode, first-try scoring rule, check confirmation, retry idempotency and unscored follow-up behavior.
2. WHEN the child interacts with a New_Type, THE Player SHALL stop current speech.
3. THE Player SHALL keep each New_Type usable without audio.
4. WHEN a demonstration, tone or video finishes, THE Player SHALL submit no answer automatically.
5. WHEN a node changes, the interaction unmounts or the child retries, THE Player SHALL clean up transient input and media without submitting twice.
6. WHEN an interaction resumes, THE Player SHALL use the Engine Step and version.

### Requirement 6: Verification and product claim (S7-6)

**User Story:** As a maintainer, I want each type proven before it is announced, so that the player claims only the support it has.

#### Acceptance Criteria

1. THE test suite SHALL include, for each New_Type, valid and invalid schema tests, mode and answer-shape tests, keyboard and accessible-state tests, reduced-motion and no-audio tests, and a realistic end-to-end fixture.
2. WHEN the Player is described as supporting all seven types across Hosts, THE Engine and capability contract SHALL first be verified by an independent Host.
3. THE release notes SHALL list exactly which types are enabled and accepted.
4. THE Player SHALL NOT count a schema definition or a disabled component alone as support for a type.
