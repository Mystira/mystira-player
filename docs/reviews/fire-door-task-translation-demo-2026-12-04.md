# Fire Door provisional task translations

The dev demo binds all 35 current task instructions to exact scene IDs and English `task.text` values from Player `origin/dev` at `864c6ff`. The lookup returns only text. The five languages are Afrikaans, German, Mexican Spanish, French and isiZulu. The UI labels this copy as a provisional demo translation pending review.

The eight initial entries came from the five `fire-door-*-first-demo-translation-proposed-2026-12-04.csv` receipts. The complete 35-scene drop-in came from Story's `fire-door-task-translations-player-dropin-v1.json` at `72220f4f3`, with its source-binding verifier and 175-cell handoff. No private MP3, clip URL, voice, or synthesized fallback is bound by this slice. A changed English task, missing scene, or unlisted task returns no translation.

The screenshot scenes `spot_corner`, `spot_backdoor`, and `spot_lights` now have exact provisional translations. Their separate idle reminders are neutral prompts supplied only when the scene ID and English task match; the earlier answer-cue wording was removed. These reminders do not use `practice.hint`, whose wrong-answer meaning is different.

Before wider use, Story still needs native-speaker and educator review of provisional wording and an explicit decision on whether task narration is required. Audio requires a separate immutable clip pin, speaker and text match, rights, authorized delivery, and audible acceptance. Dialogue comparison uses a different `sceneId + lineIndex + exact text/audio` contract; these task rows do not imply translated dialogue or a whole localized lesson.
