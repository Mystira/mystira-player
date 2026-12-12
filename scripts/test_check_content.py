"""Publication holds in check-content.py (S8, staged-scenes requirement 13.13). Run: python -m unittest scripts/test_check_content.py

Each case copies the accepted core-preview fixture (invented content), sets each scene's lines, and runs the checker in
the demo mode and the --publication mode. Nothing in content/ is changed.
"""
import copy
import pathlib
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHECKER = ROOT / "scripts" / "check-content.py"
SCHEMA = ROOT / "schema" / "story-schema-2.1.json"
BASE = yaml.safe_load((ROOT / "content" / "manor" / "core-preview.story.yaml").read_text(encoding="utf-8"))
ABSENT = object()


def run(scene_lines: list, *, clip_on_first: bool = False, publication: bool = False, extra: list | None = None):
    """Set the lines of the first two scenes (ABSENT removes the key) and run the checker on the result."""
    doc = copy.deepcopy(BASE)
    for scene, lines in zip(doc["scenes"], scene_lines):
        if lines is ABSENT:
            scene.pop("lines", None)
        else:
            scene["lines"] = lines
    if clip_on_first:
        doc["scenes"][0]["media"]["audio"] = "assets/scene-clip.mp3"
    with tempfile.TemporaryDirectory() as folder:
        path = pathlib.Path(folder) / "synthetic.story.yaml"
        path.write_text(yaml.safe_dump(doc, sort_keys=False, allow_unicode=True), encoding="utf-8")
        args = [sys.executable, str(CHECKER), str(SCHEMA), str(path)] + (["--publication"] if publication else []) + (extra or [])
        result = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
    return result.returncode, result.stdout


SPOKEN = [{"speaker": "narrator", "text": "A synthetic line."}]


class PublicationHolds(unittest.TestCase):
    def setUp(self):
        self.assertGreaterEqual(len(BASE["scenes"]), 2, "the base fixture needs two scenes")

    def test_absent_lines_are_rejected_for_publication(self):
        code, out = run([[], ABSENT], publication=True)
        self.assertEqual(code, 1, out)
        self.assertIn("1 problem(s)", out)
        self.assertIn(f"publication hold: scene '{BASE['scenes'][1]['id']}': no authored lines", out)

    def test_demo_check_passes_but_never_implies_publishability(self):
        code, out = run([[], ABSENT])
        self.assertEqual(code, 0, out)
        self.assertIn("0 problem(s)", out)
        self.assertIn("publication: not checked; 1 publication hold(s) not counted above (run with --publication)", out)
        self.assertIn(f"hold: scene '{BASE['scenes'][1]['id']}': no authored lines", out)

    def test_demo_check_states_publication_is_unchecked_even_with_no_holds(self):
        code, out = run([[], SPOKEN])
        self.assertEqual(code, 0, out)
        self.assertIn("publication: not checked; 0 publication hold(s)", out)

    def test_explicit_silence_and_authored_lines_can_publish(self):
        code, out = run([[], SPOKEN], publication=True)
        self.assertEqual(code, 0, out)
        self.assertIn("0 problem(s)", out)
        self.assertNotIn("publication hold", out)

    def test_explicit_silence_beside_a_recorded_clip_is_rejected_for_publication(self):
        code, out = run([[], SPOKEN], clip_on_first=True, publication=True)
        self.assertEqual(code, 1, out)
        self.assertIn(f"publication hold: scene '{BASE['scenes'][0]['id']}': lines: [] beside a recorded media.audio clip", out)

    def test_a_mistyped_publication_flag_fails_instead_of_running_the_demo_check(self):
        for flag in ("--publication=false", "--publish"):
            code, out = run([[], ABSENT], extra=[flag])
            self.assertEqual(code, 2, f"{flag}: {out}")
            self.assertNotIn("0 problem(s)", out)

    def test_authored_lines_beside_a_clip_are_not_a_hold(self):
        code, out = run([SPOKEN, SPOKEN], clip_on_first=True, publication=True)
        self.assertEqual(code, 0, out)


if __name__ == "__main__":
    unittest.main()
