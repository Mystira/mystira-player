# Requirements Document

## Introduction

This is Spec 2 of four for Mystira Player. It adds choice and hotspot interactions and owns shared open/practice/check behavior, practice feedback and reveal, check confirmation, and the assessment/research/result flow. Specs 3 (sequence) and 4 (inspect) reuse these shared rules.

Core contracts and renderer foundations are defined by player-core. This spec does not redefine the Engine boundary, generic session idempotency, the story YAML 2.1 format, or shared scene presentation.

Requirement numbers below were previously labelled CH1 to CH6 (and the cross-spec invariants had no number). The legacy IDs are kept in parentheses in each title.

## Glossary

- **Player**: The Mystira Player renderer, which shows nodes and submits stable answers through the Engine interface.
- **Engine**: The component behind the Engine interface that decides correctness, scoring and progression.
- **LocalEngine**: The Engine implementation that compiles story YAML into nodes and keeps check answers private.
- **Node_Schema**: The runtime schema that validates compiled nodes.
- **Mode_Logic**: The shared classifier and practice-judgment logic that decides whether an interaction is open, practice or check.
- **Feedback_Ladder**: The shared practice feedback logic that picks the message for a wrong try and decides when to reveal the target.
- **Check_Confirmation**: The shared component that requires a selection and an explicit "That's my answer" before a check answer is submitted.
- **Demo_Controls**: The standalone demo shell controls that start sessions at chosen entry points.
- **Local_Block**: The practice-local data on an interaction that lets the Player judge a practice try. Its presence makes an interaction practice mode.
- **Open mode**: Any answer moves on; correctness stays with the Engine.
- **Practice mode**: The Player judges each try from the Local_Block and gives feedback.
- **Check mode**: The child confirms an answer and the Engine judges it.

## Requirements

### Requirement 1: Choice interactions (CH1)

**User Story:** As a child, I want to answer story choices clearly, so that I can keep playing the story.

#### Acceptance Criteria

1. THE Node_Schema SHALL accept choices with stable choice IDs and labels from the Story YAML contract.
2. WHEN choices are enabled in config, THE Player SHALL render each choice as an accessible, keyboard-operable control.
3. WHEN a choice answer is submitted under the shared mode and check-confirmation rules, THE Player SHALL send its stable choice ID through the Engine interface.
4. WHERE a choice carries a Local_Block, THE Player SHALL apply the shared practice rules in Requirement 4 and Requirement 5.
5. WHERE a choice has no Local_Block, THE Player SHALL accept selection as open mode and leave correctness to the Engine.
6. WHERE a practice choice has authored feedback for the selected choice ID, THE Player SHALL use that choice-specific feedback for a wrong selection before the shared feedback fallback.
7. WHERE a correct practice choice has an authored explanatory line, THE Player SHALL present the line before offering Next, SHALL show the replacement scene image as well when one is authored, and SHALL keep the scene from advancing on the selection alone.
8. THE Player SHALL require authored alt text for a replacement scene image.
9. WHILE narration is enabled and working, THE Player SHALL offer Next after narration completes or after an explicit skip.
10. IF narration is disabled, unavailable or fails, THEN THE Player SHALL keep the text available and offer Next without waiting for audio.

### Requirement 2: Hotspot interactions (CH2)

**User Story:** As a child, I want to tap an object in the scene, so that I can explore or answer using the picture.

#### Acceptance Criteria

1. THE Node_Schema SHALL accept hotspots with stable object IDs, labels and authored positions.
2. WHEN hotspots are enabled in config, THE Player SHALL render accessible hit targets at their authored positions.
3. WHEN a hotspot answer is submitted under the shared mode and check-confirmation rules, THE Player SHALL send its stable object ID through the Engine interface.
4. WHERE a hotspot carries a Local_Block, THE Player SHALL apply the shared practice rules in Requirement 4 and Requirement 5.
5. WHERE a hotspot has no Local_Block, THE Player SHALL accept selection as open mode and leave correctness to the Engine.
6. WHEN a wrong hotspot answer is given in practice mode, THE Player SHALL use shared feedback and SHALL display no miss marker that reveals whether a location was incorrect.
7. WHERE practice feedback is authored for a selected object ID, THE Player SHALL use it before the shared feedback fallback and SHALL keep the wrong-location rule in criterion 6.

### Requirement 3: Assessment, research and result nodes (CH3)

**User Story:** As a child, I want an assessment followed by relevant research and a result, so that I can try, learn and see what happened.

**Source trace:** migrated from player-core Requirements 2.2–2.3, 5.5–5.7, 8.5–8.6, 11.3 and the assessment/follow-up portion of 19.3.

#### Acceptance Criteria

1. IF a check node carries a Local_Block, task or reveal, THEN THE Node_Schema SHALL reject it.
2. IF a check node has attempt 2 and scored true, THEN THE Node_Schema SHALL reject it.
3. WHEN a scene is listed in lesson checks, THE LocalEngine SHALL compile a check node with attempt 1 and keep its answer inside the Engine.
4. WHEN a scene has a research field, THE LocalEngine SHALL compile a research node associated with the relevant assessment answer.
5. WHEN lesson result is present, THE LocalEngine SHALL compile a result node.
6. THE LocalEngine SHALL compile check nodes with no task line and with canGoBack set to false.
7. WHEN a check is at attempt 2, THE LocalEngine SHALL mark it unscored.
8. THE Engine SHALL own check scoring and answer judgment, and THE Player SHALL receive no raw answer value.
9. WHEN the demo's assessment or follow-up assessment entry point is selected, THE Demo_Controls SHALL start a session at the corresponding compiled node.
10. THE Demo_Controls SHALL enable each assessment or follow-up entry point only when its node and interaction are supported.

### Requirement 4: Shared interaction mode (CH4)

**User Story:** As a developer, I want all interactions to follow one shared mode contract, so that choices, hotspots, sequence and inspect behave consistently.

**Source trace:** migrated from player-core Requirement 13.

#### Acceptance Criteria

1. WHERE an interaction has no Local_Block, THE Mode_Logic SHALL classify it as open.
2. WHERE an interaction has a Local_Block, THE Mode_Logic SHALL classify it as practice and judge each try from that block.
3. WHERE the node is a check, THE Mode_Logic SHALL classify it as check, SHALL give check precedence over the other modes, and THE Engine SHALL judge every try.
4. FOR ALL supported interaction nodes, THE Mode_Logic SHALL classify the node into exactly one of open, practice or check.
5. THE Mode_Logic SHALL be reused by Specs 3 and 4 with no divergent classifier.

### Requirement 5: Practice feedback and reveal (CH5)

**User Story:** As a child, I want gentle feedback when I am wrong, so that a wrong answer feels like a nudge rather than a failure.

**Source trace:** migrated from player-core Requirement 14.

#### Acceptance Criteria

1. WHEN wrong try n occurs in practice mode and no choice- or object-specific feedback applies under criterion 6, THE Feedback_Ladder SHALL use the corresponding onWrong message when present, else hint, else "Not yet. Try again."
2. WHEN a wrong try occurs, THE Feedback_Ladder SHALL accompany it with a gentle shake and low tone, and SHALL show no red cross or failure sound.
3. WHEN revealAfter wrong tries have occurred, THE Feedback_Ladder SHALL reveal the correct target, and THE Player SHALL leave the final selection to the child.
4. WHEN the child gives the correct answer in practice mode, THE Mode_Logic SHALL submit the final answer with wrongTries set to the count of wrong tries.
5. THE Player SHALL receive the correct answer for local practice judgment only through the practice-local runtime contract, and THE LocalEngine SHALL NOT copy raw content answer fields onto renderer nodes.
6. WHEN a wrong try is judged, THE Feedback_Ladder SHALL look up choice- or object-specific wrong feedback by stable submitted ID, and IF none is authored, THEN THE Feedback_Ladder SHALL apply the existing per-try onWrong, hint and built-in fallback order.
7. WHERE a correct-selection explanatory line is authored, with an optional scene-image change, THE Player SHALL present it only after local practice judgment succeeds, SHALL keep the current scene active until the line is presented and the child activates Next, and IF no such presentation is authored, THEN THE Player SHALL apply the existing correct-answer progression.
8. WHILE a node is in check mode, THE Player SHALL receive no answer-keyed outcome data and SHALL NOT use practice-local outcome presentation, and THE Engine SHALL retain correctness and scoring.
9. WHEN the child activates Next after a correct-selection presentation, THE Player SHALL submit the held answer once with its wrong-try count, SHALL preserve the same answerRequestId on retry, and SHALL NOT let scene auto-advance bypass that presentation.

### Requirement 6: Check confirmation (CH6)

**User Story:** As a child taking an assessment, I want to confirm my answer, so that an accidental tap costs no score.

**Source trace:** migrated from player-core Requirement 15.

#### Acceptance Criteria

1. WHEN a check node is at attempt 1, THE Check_Confirmation SHALL show an "Only the first try counts" banner.
2. THE Check_Confirmation SHALL require an answer selection followed by activation of "That's my answer" before submitting, and a permitted empty inspect selection SHALL count as an answer.
3. WHILE submission is in flight, THE Check_Confirmation SHALL disable the interaction.
4. WHEN a retry follows an error, THE Player SHALL reuse the same answerRequestId, and core Engine idempotency SHALL return an already-processed result without re-scoring.
5. WHEN attempt is 2, THE Check_Confirmation SHALL explain that the try does not count for the score.

### Requirement 7: Cross-spec invariants

**User Story:** As a developer, I want the Engine and Player responsibilities kept separate across the interaction specs, so that the specs stay consistent.

#### Acceptance Criteria

1. THE Engine SHALL decide correctness and progression, and THE Player SHALL render and submit stable answers.
2. THE Player SHALL contain no component that branches on child identity.
3. THE Player SHALL keep the meanings of profileId, playerId and sessionId established by player-core.
4. THE Mode_Logic and Feedback_Ladder defined in this spec SHALL be reused by sequence and inspect.
