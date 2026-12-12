# Design Document: Spec 7 Seven Interaction Coverage

## Overview

Spec 7 adds pattern, keypad and count to the four core interactions. The existing Engine returns one Step containing one node and at most one interaction. Spec 2's mode classifier, feedback ladder and check confirmation remain the single implementation for all seven types. Continue and Back remain navigation.

Before implementing keypad, inspect the current four-core acceptance records and the live schema, node, Answer and capability definitions. Record which types are actually enabled in the release under review. Freeze keypad field names, length bounds, open/practice/check data placement, unsupported behavior and its separately authored core lesson path in one reviewable contract note (task 0). Apply the same gate to pattern and count immediately before each type is built. Do not infer acceptance from a schema enum or from this design document.

Stretch interaction types are never started before the core four pass their tests.

## Architecture

Extend the authored YAML, JSON Schema, Zod story schema, runtime node union and Answer union together. The Engine supplies display order and progression and holds check judgment. The player reports stable IDs or bounded digits and never branches on profile identity.

`interactions.enabled` gates each type at validation and runtime. Unknown or disabled content produces the shared `unsupported` outcome. Enable one type at a time only after its full acceptance suite passes. Existing stories and the four core interactions keep their behavior.

Extend [the content format](../../../docs/content-format.md) and [technical specification](../../../docs/tech-spec.md) with final field definitions alongside the schema implementation. Test one fixture per type in open, practice and check mode, then run a second-host contract check through Spec 6 before claiming portable seven-type support.

## Components and Interfaces

The following are contract shapes to refine during implementation, not permission to place private check answers in a rendered Step:

| Type | Rendered prompt | Child answer | Practice-only local data |
|---|---|---|---|
| pattern | 3–4 pad IDs/labels/visuals and a 3–5 step replayable demonstration | ordered pad IDs | expected sequence and feedback |
| keypad | digit limit, optional fictional Call label; practice may show a reference | digit string | expected value and feedback |
| count | prompt plus bounded candidate region IDs/geometry/accessible labels | selected region IDs | correct IDs and feedback |

Do not emit raw keypad values or child answers in product telemetry.

Accessibility and lifecycle: use visible labels, focus rings, announced selection and completion state, minimum age-density targets, and non-audio cues. Pattern replay and keypad correction are keyboard-operable. No interaction starts a real call or navigation. No timer, animation or audio completion submits an answer. Cancel media and pending work on node change or unmount.

## Data Models

The data shapes are the table in Components and Interfaces. The final field names, bounds and data placement are not fixed yet. Task 0 freezes them in a contract note.

Pattern stimulus and answer boundary: a repeat-the-pattern check necessarily displays the pattern to remember. The demonstration is public stimulus, even though it lets an observer infer the expected input. The node must not also carry a hidden `answer`, `local.expected` or equivalent check value. If a future check requires an undisclosed sequence, author a different prompt and keep its expected value in the Engine.

Count candidate boundary: render all authored candidate regions uniformly. The set of correct targets belongs only to the practice-local contract or the Engine for checks. A selected region is highlighted as selected, never as correct/incorrect before a check submission. Region IDs must be stable across retries and resumption.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Existing content stays valid

For any valid story YAML 2.1 file that existed before this spec, validation after the schema extension still accepts it.

**Validates: Requirements 1.2**

### Property 2: Disabled types return unsupported

For any interaction type that is not enabled in `interactions.enabled`, a node using that type produces the `unsupported` outcome and does not advance.

**Validates: Requirements 1.4, 1.5**

### Property 3: Check Steps carry no private check values

For any check-mode node of type pattern, keypad or count, the rendered Step contains no Private_Check_Value field, such as a hidden expected sequence, reference or correct IDs. A pattern demonstration that is the question Stimulus is public and is not a Private_Check_Value.

**Validates: Requirements 2.9, 3.5, 4.6**

### Property 4: Keypad accepts digits within bounds

For any input string, the keypad value contains only digits and its length never exceeds the content-defined maximum.

**Validates: Requirements 3.1**

### Property 5: Count selection is neutral before check submission

For any set of selected region IDs on a check, the rendering of the selection does not differ between correct and incorrect regions.

**Validates: Requirements 4.2, 4.4**

### Property 6: Region IDs are stable

For any count node, the candidate region IDs are identical across retries and resumption.

**Validates: Requirements 4.1, 5.6**

### Property 7: Media completion never submits

For any pattern demonstration, tone or video completion event, no answer is submitted.

**Validates: Requirements 5.4**

### Property 8: Retries do not double-submit

For any sequence of retries, node changes or unmounts, each answer request is submitted at most once.

**Validates: Requirements 5.5**

## Error Handling

- Unknown or disabled content produces the shared `unsupported` outcome, with no fallback and no silent auto-advance.
- Schema validation reports descriptive errors for invalid or out-of-bounds values.
- On node change, unmount or retry, the player cancels media and pending work so nothing is submitted twice.
- If a future pattern check requires an undisclosed sequence, author a different prompt and keep its expected value in the Engine.

## Testing Strategy

Each type has valid and invalid schema tests, mode and answer-shape tests, keyboard and accessible-state tests, reduced-motion and no-audio tests, and a realistic end-to-end fixture. Add invalid, disabled and 2.1-backward-compatibility tests for each type. Test one fixture per type in open, practice and check mode. Run a second-host contract check through Spec 6 before claiming portable seven-type support.

Properties 1 to 8 are candidates for property-based tests, using a property-based testing library (none is installed yet) with at least 100 iterations each, tagged `Feature: seven-interactions, Property N`. Properties that depend on rendering use component tests instead. Per the workspace testing rule, a test plan is shown and approved before any test file is written.
