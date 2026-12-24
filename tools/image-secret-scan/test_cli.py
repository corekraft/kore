import contextlib
import hashlib
import io
import json
import pathlib
import unittest

import cli
from test_scan import VALUE, ScanCase, fake_scanner


def entry(**changes):
    written = {
        "image": "service",
        "path": "app/env",
        "rule": "planted",
        "sha256": hashlib.sha256(VALUE).hexdigest(),
        "reason": "A made-up value of a test.",
    }
    return {**written, **changes}


class CommandCase(ScanCase):
    def main(self, *images, accepted=None, known=(), arguments=None):
        out = self.folder / "digests"
        command = ["--scanner", "trufflehog", "--out", str(out)]
        if accepted is not None:
            path = self.folder / "image-secret-scan-accepted.json"
            path.write_text(accepted if isinstance(accepted, str) else json.dumps(accepted))
            command += ["--accepted", str(path)]
        for name in known:
            command += ["--known", name]
        command += ["%s=%s" % image for image in images] if arguments is None else arguments
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed), contextlib.redirect_stderr(printed):
            code = cli.main(command, fake_scanner())
        self.assertNotIn(VALUE.decode(), printed.getvalue())
        return code, printed.getvalue(), out.read_text() if out.exists() else ""


class PassAndStopTest(CommandCase):
    def test_writes_the_sha256_of_each_image_file_that_passes(self):
        image = self.image([("a", b"hello")])

        code, _, digests = self.main(image)

        self.assertEqual(0, code)
        self.assertEqual("service %s\n" % hashlib.sha256(pathlib.Path(image[1]).read_bytes()).hexdigest(), digests)

    def test_names_the_place_of_a_finding_and_writes_no_sha256(self):
        code, printed, digests = self.main(self.image([("app/env", VALUE)]))

        self.assertEqual(1, code)
        self.assertIn("service: layer 1: app/env:1: planted", printed)
        self.assertEqual("", digests)

    def test_refuses_a_run_with_no_image(self):
        with self.assertRaises(SystemExit) as raised, contextlib.redirect_stderr(io.StringIO()):
            cli.main(["--scanner", "trufflehog", "--out", str(self.folder / "digests")], fake_scanner())

        self.assertNotEqual(0, raised.exception.code)

    def test_says_what_to_check_when_an_image_file_cannot_be_read(self):
        code, printed, _ = self.main(arguments=["service=%s" % (self.folder / "missing.tar")])

        self.assertEqual(1, code)
        self.assertIn("then rerun the workflow", printed)

    def test_says_how_to_write_an_image_argument(self):
        code, printed, _ = self.main(arguments=["service"])

        self.assertEqual(1, code)
        self.assertIn("name=file", printed)


class DraftTest(CommandCase):
    def drafted(self):
        draft = self.folder / "draft.json"
        image = self.image([("app/env", VALUE)])
        code, printed, _ = self.main(arguments=["--draft", str(draft), "%s=%s" % image])
        return image, draft, code, printed

    def test_writes_an_entry_with_an_empty_reason_for_a_finding_and_prints_the_file_but_no_sha256(self):
        _, draft, code, printed = self.drafted()

        self.assertEqual(1, code)
        self.assertEqual([entry(reason="")], json.loads(draft.read_text()))
        self.assertIn(str(draft), printed)
        self.assertNotIn(hashlib.sha256(VALUE).hexdigest(), printed)

    def test_passes_the_image_when_the_drafted_entry_has_a_reason(self):
        image, draft, _, _ = self.drafted()
        written = [{**drafted, "reason": "A made-up value of a test."} for drafted in json.loads(draft.read_text())]

        code, _, _ = self.main(image, accepted=written)

        self.assertEqual(0, code)

    def test_writes_no_draft_over_a_file_that_is_there(self):
        draft = self.folder / "draft.json"
        draft.write_text("kept")

        code, printed, _ = self.main(arguments=["--draft", str(draft), "%s=%s" % self.image([("app/env", VALUE)])])

        self.assertEqual((1, "kept"), (code, draft.read_text()))
        self.assertIn("Give --draft a new file", printed)

    def test_says_at_a_finding_how_to_draft_its_entry_on_your_computer(self):
        _, printed, _ = self.main(self.image([("app/env", VALUE)]))

        self.assertIn("on your computer with --draft", printed)


class AcceptedEntryTest(CommandCase):
    def test_lets_the_finding_of_a_written_entry_pass_and_prints_the_entry_with_its_reason(self):
        code, printed, digests = self.main(self.image([("app/env", VALUE)]), accepted=[entry()])

        self.assertEqual(0, code)
        self.assertIn("accepted: service: app/env: planted: A made-up value of a test.", printed)
        self.assertIn("service ", digests)

    def test_stops_at_a_second_finding_that_no_entry_names(self):
        image = self.image([("app/env", VALUE), ("app/other", VALUE)])

        code, printed, digests = self.main(image, accepted=[entry()])

        self.assertEqual(1, code)
        self.assertIn("service: layer 1: app/other:1: planted", printed)
        self.assertEqual("", digests)

    def test_stops_at_an_entry_that_matches_nothing_after_its_file_changed(self):
        code, printed, _ = self.main(self.image([("app/env", VALUE + b"9")]), accepted=[entry()])

        self.assertEqual(1, code)
        self.assertIn("matches nothing", printed)

    def test_leaves_alone_an_entry_for_an_image_that_this_run_does_not_scan(self):
        code, _, _ = self.main(self.image([("a", b"")]), accepted=[entry(image="agent-sandbox")], known=["agent-sandbox"])

        self.assertEqual(0, code)

    def test_refuses_an_entry_that_is_not_complete_and_says_which_fields_it_needs(self):
        for written in (entry(reason=" "), entry(skip="all"), entry(image="other")):
            with self.subTest(written):
                code, printed, _ = self.main(self.image([("app/env", VALUE)]), accepted=[written])

                self.assertEqual(1, code)
                self.assertIn("image, path, rule, sha256, reason", printed)

    def test_names_the_file_of_entries_that_is_not_a_json_list(self):
        for text in ("{", '{"image": "service"}'):
            with self.subTest(text):
                code, printed, _ = self.main(self.image([("a", b"")]), accepted=text)

                self.assertEqual(1, code)
                self.assertIn("image-secret-scan-accepted.json", printed)


if __name__ == "__main__":
    unittest.main()
