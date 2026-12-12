# Fire Door Max plates: local Player check (2026-12-04)

**Scope:** owner-approved immediate dev demo only. Yolandi's exact
`mummys-party-layouts-final.zip` JPGs are used as selected scene images, labels
included. The ZIP SHA-256 is
`A93D38C838EE9C6347101EF615E6270C663D763C77AA0F2839BD0E146189A256`. This is not
canonical Story media, rights clearance or Release approval.

This section adds the 23 Max scenes that #91 did not serve. With the six from
#91, all **29** authored Max scenes are now plated and the pinned manifest holds
61 entries. Sources are Stage [#5759][stage] and Story's 77-scene source manifest
at workspace `ede5ec4651887bfbb9745b550867add764afd533`.

[stage]: https://github.com/phoenixvc/mystira-workspace/pull/5759

## Byte custody

Each ZIP entry was read in memory and checked on byte length, SHA-256 and JPEG
dimensions **before** anything was written; a failure on any one aborts the whole
set, so a partially trusted drop cannot land. Hashes were then confirmed at four
layers: working tree, committed git blob, `dist/` after `pnpm build`, and the
bytes the preview server actually returned.

All 13 rows that Stage #5759's plan/phone slice pins reconcile three ways —
Stage == Story == disk — **including the six #91 already served**. Those six were
extracted by a different agent at a different time, so their agreement is the
control showing the ZIP has not been re-cut underneath the earlier section.

## Traversal

The Max lesson path was walked end to end at three viewports on an isolated
preview port, answering correctly at every choice from `practice.answer.branch`
in the authored YAML. The sign exercise marks lines 2, 3 and 4; the order
exercise places Get low, Find the clear door, Go out, Meet at the lamp post,
Call the fire service — both per the 2026-12-04 baseline trace.

| Viewport | Max scenes reached | Missing | Picture box | Console errors | HTTP 4xx/5xx |
| --- | ---: | ---: | --- | ---: | ---: |
| 1440×900 | 29/29 | 0 | 1096.19 × 611.81 | 0 | 0 |
| 1280×720 | 29/29 | 0 | 876.95 × 489.45 | 0 | 0 |
| 390×844 | 29/29 | 0 | 374 × 208.73 | 0 | 0 |

The 1440 and 390 picture boxes match Stage #5759's measured
`1096.19×611.81` and `374×208.73` exactly, and are identical across all 29
scenes. Every plate decoded at its pinned 1376×768; no broken images.

**Scene order reached**, identical at all three viewports and matching the
authored order: `max_s1_01`, `_after`, `max_s1_02`, `_after`, `max_s1_03`,
`_after`, `max_s1_04`, `_after`, `max_s1_05`, `max_s2_06`, `_after`,
`max_s2_07`, `_after`, `max_s2_08`, `_after`, `max_s2_09`, `_after`,
`max_s2_10`, `max_s3_11`, `_after`, `max_s3_12`, `_after`, `max_s3_13`,
`_after`, `max_s3_14`, `_after`, `max_s3_15`, `_after`, `max_end`. Each scene
served its own pinned bytes and no id repeated out of order.

**On "no state skipped or reused":** byte-distinctness between consecutive
plates is *not* evidence of a distinct visual state — every plate carries a
unique burned-in scene label, so consecutive plates always differ in bytes. That
check cannot fail and is not cited. Distinct states were established by eye
instead, against Stage #5759's own row text, for seven of its thirteen rows:
`max_s2_07` (room check), `max_s2_08` (garden by the lamp post), `max_s2_09`
(line 4 struck, two-choice phone), `max_s3_14` (phone showing 121/112/211),
`max_s3_14_after` (panic, dark phone), `max_s3_15` (Ghost worried, group
present) and `max_s3_15_after` (red FIRE SERVICE ON OUR WAY, Ghost pleased). All
seven matched. The other six slice rows were already served by #91, are
unchanged here, and were re-proved by hash rather than by eye.

**Answer rows at 390px.** Stage #5759 item 4 asks for ordered list rows of at
least 48px. Measured across all 11 Max choice scenes: 32 answer rows, every one
**48px or more** (one 70px two-line option), font 17.6px. Zero rows under 48px.

**Requests.** A later 390px run added a `requestfailed` listener, since the
first runs counted only HTTP 4xx/5xx. It recorded 12 aborted requests, all
`net::ERR_ABORTED` on `opening_video.mp4` (5) and `end_video.mp4` (7) from skip
and navigation — the behaviour the 2026-12-04 baseline trace already noted.
**None on a layout JPG**, and still zero HTTP 4xx/5xx and zero console errors.

**No duplicate cast.** Zero stage character buttons and zero
`/poses/`, `/pieces/` or `/effects/` images on any plated scene, so nothing is
drawn a second time over the painted art. The `/characters/*.png` that do appear
are the speaker portraits in the dialogue strip: measured at 58×58 at y=747 while
the picture ends at y=648, outside the picture element and not overlapping it.

## Tap bounds

**Unchanged, and none exist to change.** No Max scene carries `objects` or a
branch `object_id`, so the section has no authored picture targets;
`demoHitRects` has no Max entry and is untouched. Max answers are semantic list
controls. This matches Stage #5759 item 3, "the current Max map has no picture
object IDs" — there is no inferred hit region on printed poster lines or painted
phone buttons.

## Findings for Stage — reported, not changed

1. **`max_end` loses the authored three-step recap.** The scene carries an
   overlay reading "1. Spot it. 2. Plan it. 3. Get out.", and plating clears
   overlays because the JPG is meant to paint them. The supplied `max_end.jpg`
   does **not** contain that text. `zoe_end` has the identical overlay and the
   same gap, already shipped in #94 — so this is a pre-existing content gap
   across both end plates, not a regression introduced here. Stage/Story owns
   whether the recap is painted into the art or the overlay is retained.
2. **`max_s3_12_after` resolves an earlier composition note.** The 2026-12-02
   assets review recorded "floor arrow in middle, not by back door". In the
   supplied plate the green arrow sits at the right-hand back door, with the
   vampire, mummy and skeleton all crawling low under ceiling smoke.

Both are reported here rather than corrected: authored composition is Stage's to
change, under a new saved revision.

## Boundary

Local build and preview evidence only. The deployed dev Player is unchanged.
Served verification — deployed commit, bundle SHA-256, served JPG SHA-256 and
screenshots per Stage #5759's acceptance receipt — remains open and is listed
unchecked in the pull request. Audible checks, wrong-answer feedback branches and
the Choice practice / Sequence / Inspect entry points were not traversed.
Canonical Story asset versions, rights, Release approval and signed-in creator
acceptance remain separate gates.

Machine-readable detail: [`local-results.json`](local-results.json).
