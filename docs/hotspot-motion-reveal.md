# Tap, move, reveal

`hotspots.motion-reveal@1` is an opt-in extension to a local practice hotspot on a single static plate. The correct hotspot may supply one decorative cut-out: `reveal.motion = { imageUrl, from: { x, y }, to: { x, y }, width, height, durationMs }`. The start/end and size are normalized to the painted plate, stay inside it, and describe one translation of 120–1500 ms. A tap or keyboard activation moves it and then exposes the existing text clue. Reduced motion skips the transition and shows the same clue and final placement. The clue does not submit an answer; **Next** remains deliberate. Leaving the Step cancels the reveal.

This is a Player-only synthetic slice. No Studio editor, drag, flip/3D motion, host scoring, private-plate grants or live deployment. Use approved display images; the decorative cut-out is ignored by assistive technology and the clue text carries the meaning.
