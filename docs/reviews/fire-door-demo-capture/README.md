# Fire Door selected JPG plates: local Player check (2026-12-04)

**Scope:** owner-approved immediate dev demo only. Yolandi's exact `mummys-party-layouts-final.zip` JPGs are used as selected scene images, labels included. The ZIP SHA-256 is `A93D38C838EE9C6347101EF615E6270C663D763C77AA0F2839BD0E146189A256`. This is not canonical Story media or Release approval.

The [served plate manifest](../../../public/mummys-party/layouts/manifest.json) pins 25 selected `layouts/<scene_id>.jpg` entries. The local Vite Player component rendered all 25 at 1440px and 390px. All 50 HTTP responses matched their ZIP SHA-256 pins, decoded to 1376×768, and showed no duplicate cast or piece layers. The production build also copied all 25 JPGs with identical hashes. [Full local results](local-results.json) record each scene and width. This is local build evidence; Kiro must repeat the hash and interaction checks on the deployed dev Player before recording.

Visual samples:

- [`q1_where` poster hover and focus, 1440px](q1_where-hover-1440.png) and [`q1_find` six printed rows, 1440px](q1_find-1440.png)
- [`q1_find` semantic list, 390px](q1_find-390.png) and [Zoe phone number choices, 390px](zoe_s3_11-390.png)
- [Max's first plan, 1440px](max_s2_06-1440.png), [three red strikes, 1440px](max_s2_06_after-1440.png), and [finished plan, 390px](max_s2_10-390.png)

Desktop `q1_where` poster hover/focus and its branch to `q1_find` passed; desktop `q1_find` paper-row hover and its branch to `q1_verify` passed. At 390px, image hotspots become accessible semantic choices. `q1_where` choices now follow the picture's left-to-right poster/Cat/Witch order; Zoe's 121/112/211 choices remain available below the painted phone. The six poster rows are visible, but only the three existing authored rows are selectable; Story has not approved responses for rows 4–6. Max's five-line plan remains a separate inspect control below the painted sign; its correction behavior needs a capture-build check.

The refreshed `q1_where` hover screenshot shows the demo hotspot's 12% surface fill and accent outline; the poster wording remains legible. The browser reported three focusable poster/Cat/Witch targets in that order. TypeScript, the targeted plate tests, and the production build passed after this hover adjustment.

The existing opening-video source is `public/mummys-party/videos/opening_video.mp4`, SHA-256 `ED8D9F82B8ABBC5C66ADE872C4598A48EB87E7220EAA43C2377FABB3A2A94386`. Its dev serving and use pin have not been checked here. The labelled `opening_video.jpg` is only an empty-room reference still.

The selected source JPGs and their manifest are for the dev capture build. Canonical Story rights evidence, immutable asset versions, display renditions, Release approval, and signed-in creator acceptance remain separate gates.
