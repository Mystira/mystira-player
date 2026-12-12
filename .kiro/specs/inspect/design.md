# Design Document: inspect

## Overview

Spec 4 adds inspect interactions: the child reads a fictional message, page or sign, marks suspicious parts, then submits the selected part IDs. It reuses shared Engine, session, mode, feedback, check-confirmation and presentation contracts.

Inspect is the first core interaction type to cut when time is short. When `inspect` is disabled in `config.interactions.enabled`, the Engine returns the shared unsupported state for inspect content, and the player does not substitute another interaction at runtime. Cutting inspect from a lesson is a content decision: the approved lesson content is authored with a core-interaction fallback such as choices, and that authoring is outside this spec.

## Architecture

Ownership:

- `player-core` owns the Engine/session protocol, scene presentation, density, audio lifecycle and generic navigation.
- `choices-hotspots` owns shared modes, practice feedback/reveal, answer privacy and check confirmation.
- This spec owns inspect schema, document presentation, part selection and inspect-specific verification.
- Content remains fictional and uses `.example` domains; displayed links and buttons are inert.

Cross-spec reuse: use shared contracts from player-core and choices-hotspots. Do not introduce a second mode classifier, feedback ladder, confirmation component or answer transport.

Safety boundary: all sample names, organizations, URLs and brands are invented. Use only reserved `.example` hostnames. Links and buttons are inert display content, never anchors to live websites and never prompt for or transmit credentials. Images must be approved local assets with safe alt text.

## Components and Interfaces

`InspectView` renders the document using role-specific layout: sender/heading metadata, readable text blocks, distinct link/button styling, image alternatives, price callouts and footer. Part selection is a toggle keyed by stable part ID. Selection alone never answers or advances.

Done submits the selected IDs once the configured minimum is met. `minMarks: 0` also renders an explicit “Nothing is wrong” action which submits an empty list. In check mode, pass the selection through Spec 2's confirmation step. In open/check mode the Engine decides correctness; practice mode compares against `local.flagged` and consumes shared feedback/reveal behavior.

Every part control has an accessible name based on its role and text, communicates pressed/selected state, supports keyboard activation and retains visible focus. A polite status announces selection count and unmet minimum. Ensure document content remains readable at the active density and that selection styling is not conveyed by color alone. Respect reduced motion; interaction stops speech through the core lifecycle.

## Data Models

Runtime contract:

```typescript
type PartRole = "sender" | "heading" | "text" | "link" | "button" | "image" | "price" | "footer";

type InspectDocument = {
  kind: "message" | "page" | "sign";
  title: string;
  parts: Array<{
    id: string;
    role: PartRole;
    text: string;
    imageUrl?: string;
    alt?: string;
  }>;
};

interface InspectInteraction {
  type: "inspect";
  document: InspectDocument; // 3..8 uniquely identified parts
  minMarks?: number; // defaults to 1; zero permits an empty response
  local?: { flagged: string[]; feedback?: Feedback }; // practice only
}

type InspectAnswer = { kind: "inspect"; partIds: string[] };
```

Validate the role enum, document kind, part bounds, unique IDs and `minMarks` range. Treat links and buttons as visual document parts; do not render them as outbound navigation or executable actions. Keep the raw source `practice.answer.parts` inside the Engine and expose only the transformed `local.flagged` practice value.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Submission is the selected subset in document order, and only explicit actions submit

For any inspect document and any selected subset of its part IDs, the submitted answer contains exactly that subset in deterministic document order, and for any sequence of part toggles, a submission occurs only on an explicit Done action or the empty-response action; in check mode that action first opens the shared confirmation, and the answer is submitted when the child confirms.

**Validates: Requirements 2.2, 3.1, 3.3**

## Error Handling

- Schema validation rejects duplicate part IDs, unsupported roles, out-of-range `minMarks` and part counts outside 3 to 8 (Requirements 1.4).
- When `inspect` is absent from `config.interactions.enabled`, the Engine returns the shared unsupported state and no runtime fallback occurs (Requirements 6.1).
- Done stays disabled until the selected count meets `minMarks` (Requirements 3.2).
- Links and buttons never navigate; raw answers never reach renderer nodes (Requirements 5.4, 4.4).

## Testing Strategy

- Schema tests: all kinds/roles accepted; 3 and 8 parts accepted; 2 and 9 rejected; duplicate IDs, invalid roles and out-of-range `minMarks` rejected; default minimum is 1.
- Renderer tests: role-specific parts display, selecting toggles state, Done threshold, explicit empty response when minimum is zero, no submission on selection.
- Mode tests: open/check submit to Engine; check uses shared confirmation; practice uses transformed flagged IDs and shared feedback.
- Accessibility/safety tests: keyboard controls, selected state announcements, contrast/state cue, inert links/buttons and no non-example external domains in fixtures.
- Property: for any selected subset of part IDs, the submitted answer is exactly that subset in deterministic document order, and only explicit Done or the empty-response action submits (Property 1). No property-testing library is installed yet; when one is added, run at least 100 iterations, tagged **Feature: inspect, Property 1: Submission is the selected subset in document order, and only explicit actions submit**.
