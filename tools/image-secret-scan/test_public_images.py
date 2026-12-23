import contextlib
import io
import json
import pathlib
import tempfile
import unittest

import public_images

JIB = {"name": "service", "builder": "jib", "visibility": "public"}
DOCKERFILE = {"name": "web", "visibility": "public"}
PRIVATE = {"name": "kept", "builder": "jib"}


class PublicImagesTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.app = pathlib.Path(folder.name)

    def scanned(self, entries, *folders, code=0):
        (self.app / "images.json").write_text(json.dumps(entries))
        calls = []

        def command(argv):
            calls.append(argv)
            return code

        arguments = ["--app", str(self.app), *folders, "--scanner", "trufflehog", "--out", str(self.app / "out")]
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            given = public_images.main(arguments, command)
        return given, calls, printed.getvalue()

    def test_scans_each_public_image_with_its_file_in_the_folder_of_its_builder(self):
        _, calls, _ = self.scanned([JIB, DOCKERFILE, PRIVATE], "--jib", "/tar/jib", "--other", "/tar/other")

        self.assertEqual(["service=/tar/jib/service.tar", "web=/tar/other/web.tar"], [part for part in calls[0] if "=" in part])

    def test_leaves_the_images_of_a_folder_that_it_was_not_given(self):
        _, calls, _ = self.scanned([JIB, DOCKERFILE], "--jib", "/tar/jib")

        self.assertEqual(["service=/tar/jib/service.tar"], [part for part in calls[0] if "=" in part])

    def test_gives_the_accepted_file_of_the_application_and_the_name_of_each_image(self):
        _, calls, _ = self.scanned([JIB, PRIVATE], "--jib", "/tar/jib")

        given = " ".join(calls[0])
        self.assertIn("--accepted %s" % (self.app / "image-secret-scan-accepted.json"), given)
        self.assertIn("--known service --known kept", given)

    def test_knows_the_names_of_the_images_that_the_run_leaves_out(self):
        (self.app / "all.json").write_text(json.dumps([JIB, DOCKERFILE]))

        for case, file, known in (("left out", "all.json", "--known service --known web"), ("no such file", "none.json", "--known service j")):
            with self.subTest(case):
                _, calls, _ = self.scanned([JIB], "--jib", "j", "--all", str(self.app / file))

                self.assertIn(known, " ".join(calls[0]).replace("service=j/service.tar", "j"))

    def test_gives_the_exit_code_of_the_scan(self):
        code, _, _ = self.scanned([JIB], "--jib", "/tar/jib", code=1)

        self.assertEqual(1, code)

    def test_says_how_to_fix_an_images_list_that_it_cannot_read(self):
        unreadable = {"not JSON": "{", "no name": '[{"visibility": "public"}]', "not a list": "7", "an object": "{}", "a text": '""'}
        for case, content in unreadable.items():
            with self.subTest(case):
                (self.app / "images.json").write_text(content)
                arguments = ["--app", str(self.app), "--jib", "/tar/jib", "--scanner", "trufflehog", "--out", str(self.app / "out")]
                with contextlib.redirect_stderr(io.StringIO()) as printed:
                    code = public_images.main(arguments, self.fail)

                self.assertEqual(1, code)
                self.assertIn("Fix images.json", printed.getvalue())

    def test_runs_no_scan_and_writes_an_empty_file_when_there_is_no_public_image(self):
        code, calls, printed = self.scanned([PRIVATE], "--jib", "/tar/jib")

        self.assertEqual((0, []), (code, calls))
        self.assertEqual("", (self.app / "out").read_text())
        self.assertIn("no public image", printed)


if __name__ == "__main__":
    unittest.main()
