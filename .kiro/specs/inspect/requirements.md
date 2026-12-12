# Requirements Document

## Introduction

Spec 4 of the four core interaction specs. It defines an interaction in which a child examines a fictional message, page or sign and marks the parts that provide evidence. Shared open, practice and check behavior comes from [choices-hotspots](../choices-hotspots/requirements.md). Inspect content uses invented names and reserved `.example` domains only.

## Glossary

- **Inspect_Schema**: The validation rules for inspect interaction content.
- **Inspect_Renderer**: The player component that presents a fictional document and lets the child mark parts.
- **Player**: The mystira-player application that renders nodes and submits answers to the Engine.
- **Engine**: The component that decides what comes next and whether an answer is right.
- **LocalEngine**: The Engine implementation that compiles story YAML into nodes and keeps raw answers private.
- **Part**: One identified element of an inspect document, with a role and text.
- **minMarks**: The minimum number of selected parts required before Done is enabled.
- **Done**: The explicit action that submits the selected parts.
- **Open_Mode**: Any answer moves on.
- **Practice_Mode**: The player gives feedback on each try, using the feedback ladder and `revealAfter`.
- **Check_Mode**: The child confirms with the shared confirmation flow and the Engine judges.

## Requirements

### Requirement 1: Inspect content schema (Requirement 1)

**User Story:** As a content author, I want to describe a fictional document as typed parts, so a child can inspect it safely and accessibly.

#### Acceptance Criteria

1. THE Inspect_Schema SHALL accept document kinds `message`, `page` and `sign`, a title, and 3 to 8 parts.
2. THE Inspect_Schema SHALL require each part to have a stable unique `id`, a supported role (`sender`, `heading`, `text`, `link`, `button`, `image`, `price` or `footer`), and text with optional image URL and alt text.
3. THE Inspect_Schema SHALL accept optional `minMarks` from 0 through the number of parts and SHALL default it to 1.
4. IF a document has duplicate part IDs, an unsupported role, an invalid minimum or a part count outside 3 to 8, THEN THE Inspect_Schema SHALL reject the document.
5. THE Inspect_Schema SHALL require inspect fixtures to use invented identities and brands and reserved `.example` domains, and fixtures SHALL direct a child to no real service and collect no credentials.

### Requirement 2: Inspect rendering and selection (Requirement 2)

**User Story:** As a child, I want to mark parts of a document that look suspicious, so I can show what gives it away.

#### Acceptance Criteria

1. THE Inspect_Renderer SHALL present the document structure and visual hierarchy according to its `kind` and each part's role.
2. WHEN a part is activated, THE Inspect_Renderer SHALL toggle that part's selected state without advancing or submitting the node.
3. THE Inspect_Renderer SHALL show selected parts clearly and expose selected state to assistive technology.
4. THE Inspect_Renderer SHALL provide keyboard-operable part controls with visible focus and meaningful accessible names.
5. WHEN `minMarks` is zero, THE Inspect_Renderer SHALL show a “Nothing is wrong” action that selects an empty answer, and in Check_Mode the shared confirmation SHALL occur before submission.

### Requirement 3: Submission (Requirement 3)

**User Story:** As a child, I want to review my marks before sending them, so I can correct accidental taps.

#### Acceptance Criteria

1. THE Inspect_Renderer SHALL provide an explicit Done action and SHALL submit nothing on part selection.
2. WHILE the selected count is below `minMarks`, THE Inspect_Renderer SHALL keep the Done action disabled, except that the “Nothing is wrong” action permits the empty answer and follows the active mode's submission flow.
3. WHEN Done is activated, THE Player SHALL submit an answer of kind `inspect` with the selected stable part IDs in document order.
4. WHILE in Check_Mode, THE Player SHALL use the shared confirmation flow defined in Spec 2 for submissions.

### Requirement 4: Shared modes and answer privacy (Requirement 4)

**User Story:** As a content author, I want inspect to behave like the other interactions in each mode, so lessons feel consistent and answers stay private.

#### Acceptance Criteria

1. THE Inspect_Renderer SHALL use the shared mode classifier and practice feedback contract defined in Spec 2.
2. WHILE in Open_Mode or Check_Mode, THE Player SHALL submit to the Engine without determining correctness locally.
3. WHILE in Practice_Mode, THE Player MAY compare selected IDs with transformed `local.flagged` data and SHALL use the shared feedback ladder and `revealAfter` behavior.
4. THE LocalEngine SHALL keep raw source answers off renderer nodes, and check answers SHALL remain Engine-private.

### Requirement 5: Accessibility and safety (Requirement 5)

**User Story:** As a child using assistive technology or a small screen, I want inspect to be usable and safe, so I can play without barriers or risk.

#### Acceptance Criteria

1. THE Inspect_Renderer SHALL meet the active age-density target for controls and tap targets.
2. THE Inspect_Renderer SHALL announce selection changes and the minimum selection requirement to assistive technology.
3. WHERE reduced motion is enabled, THE Inspect_Renderer SHALL avoid non-essential motion while retaining a clear selected state.
4. THE Inspect_Renderer SHALL keep inspect document content fictional, including when link or button roles are rendered, and controls SHALL navigate to no real destination.
5. WHILE dialogue audio plays, THE Inspect_Renderer SHALL keep inspect controls usable, and interaction input SHALL stop current speech through the core lifecycle.

### Requirement 6: Configuration and unsupported behavior (Requirement 6)

**User Story:** As an operator, I want inspect to be switchable by configuration, so unsupported content fails in a known way.

#### Acceptance Criteria

1. WHEN `inspect` is absent from `config.interactions.enabled`, THE Engine SHALL return the shared unsupported state for inspect content.
2. WHEN `inspect` is enabled, THE standalone demo SHALL not require app-specific knowledge of child identity.
