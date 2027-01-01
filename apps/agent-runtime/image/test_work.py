import base64
import errno
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock
import urllib.error
import urllib.request
import warnings
import zipfile

import claude_input
import relay
import work

TICKET = "Fix the typo.\n$(touch /tmp/never)\n"
FILE, FOLDER, LINK, FIFO, CHAR, SOCKET = 0o100644, 0o040755, 0o120777, 0o010644, 0o020644, 0o140644


def entry(name, mode):
    member = zipfile.ZipInfo(name)
    member.external_attr = mode << 16
    return member


def archive(files, top="corekraft-kore-0123456"):
    stored = io.BytesIO()
    with zipfile.ZipFile(stored, "w", zipfile.ZIP_DEFLATED) as zipped:
        for name, content in files.items():
            zipped.writestr(entry(top + "/" + name, 0o100755 if name.endswith(".sh") else FILE), content.encode())
    return stored.getvalue()


def members(*given):
    stored = io.BytesIO()
    with zipfile.ZipFile(stored, "w", zipfile.ZIP_DEFLATED) as zipped, warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for name, mode in given:
            zipped.writestr(entry(name, mode), b"")
    return stored.getvalue()


SOURCE = archive({"README.md": "read me\n", ".gitignore": "*.log\n", "kept.log": "kept\n", "bin/run.sh": "true\n"})


class Claude:
    def __init__(self):
        self.works = True
        self.waits = True
        self.starts = True
        self.said = []

    def ensure_waiting(self):
        if not self.waits:
            raise claude_input.NotWaiting("No Claude Code waits.", "NO_CLAUDE_CODE")

    def is_working(self):
        return self.works

    def say(self, sentence):
        self.ensure_waiting()
        self.said.append(sentence)
        if not self.starts:
            raise claude_input.NotStarted("Claude Code did not start")


class WorkCase(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.addCleanup(self.home.cleanup)
        self.folder = os.path.join(self.home.name, "ticket")
        self.claude = Claude()
        self.work = work.Work(self.folder, self.claude)

    def path(self, *parts):
        return os.path.join(self.folder, *parts)

    def read(self, *parts):
        with open(self.path(*parts)) as file:
            return file.read()

    def git(self, *arguments):
        return subprocess.run(["git", "-C", self.path("source"), *arguments], capture_output=True, text=True, check=True).stdout

    def end(self):
        open(self.path("done"), "w").close()

    def restart(self):
        self.work = work.Work(self.folder, self.claude)

    def fail_at(self, step, failure):
        made = []

        def counted(real):
            def call(*arguments):
                made.append(arguments)
                if len(made) == step:
                    raise failure
                return real(*arguments)

            return call

        return mock.patch.multiple(os, rename=counted(os.rename), replace=counted(os.replace))

    def assert_ticket_and_source_belong_together(self):
        if self.read("ticket.md") == "next":
            self.assertEqual("notStarted", self.work.read(8520)["state"])
        else:
            self.assertEqual("ended", self.work.read(8519)["state"])


class Killed(BaseException):
    pass


class WorkTest(WorkCase):
    def test_puts_the_source_below_its_top_folder_and_the_ticket_text_in_a_file(self):
        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual("read me\n", self.read("source", "README.md"))
        self.assertTrue(os.access(self.path("source", "bin", "run.sh"), os.X_OK))
        self.assertEqual(TICKET, self.read("ticket.md"))

    def test_types_one_fixed_sentence_that_names_the_files_and_holds_no_ticket_text(self):
        self.work.start(8519, TICKET, SOURCE)
        [sentence] = self.claude.said
        for name in ("ticket.md", "source", "done"):
            self.assertIn(self.path(name), sentence)
        self.assertNotIn("typo", sentence)
        self.assertNotIn("8519", sentence)
        self.assertNotIn("\n", sentence)

    def test_types_the_whole_sentence_that_says_no_push_no_branch_and_no_commit(self):
        self.work.start(8519, TICKET, SOURCE)
        [sentence] = self.claude.said
        expected = (
            "Read the file %s and do the work that it describes in the folder %s. "
            "Do not push, make no branch and make no commit. "
            "When the work is complete, create the empty file %s."
            % (self.path("ticket.md"), self.path("source"), self.path("done"))
        )
        self.assertEqual(expected, sentence)

    def test_makes_one_base_commit_that_holds_each_file_of_the_source(self):
        self.work.start(8519, TICKET, SOURCE)
        self.assertEqual([".gitignore", "README.md", "bin/run.sh", "kept.log"], self.git("ls-files").split())
        self.assertEqual(self.work.base, self.git("rev-parse", "HEAD").strip())
        self.assertEqual("1", self.git("rev-list", "--count", "HEAD").strip())
        self.assertEqual("", self.git("status", "--porcelain"))

    def test_lets_the_agent_commit_in_the_source(self):
        self.work.start(8519, TICKET, SOURCE)
        self.git("commit", "--allow-empty", "-m", "work")

    def test_changes_nothing_when_claude_code_does_not_wait(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()
        self.claude.waits = False
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, "other", archive({"other": "x"}))
        self.assertEqual(TICKET, self.read("ticket.md"))
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))

    def test_says_that_the_work_did_not_start_and_tries_again_only_when_asked(self):
        self.claude.starts = False
        self.assertEqual({"state": "notStarted", "error": "Claude Code did not start. The sentence can be in the input line: read terminal main before another call."}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual(1, len(self.claude.said))
        self.claude.starts = True
        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual(2, len(self.claude.said))

    def test_starts_nothing_again_for_the_same_number(self):
        self.work.start(8519, TICKET, SOURCE)
        with open(self.path("source", "README.md"), "w") as file:
            file.write("changed by the agent\n")
        self.claude.waits = False
        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))
        self.end()
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual("changed by the agent\n", self.read("source", "README.md"))
        self.assertEqual(1, len(self.claude.said))

    def test_an_older_ticket_after_a_newer_one_starts(self):
        newer = "Fix the newer ticket, #200.\n"
        older = "Fix the older ticket, #100.\n"
        self.assertEqual({"state": "working"}, self.work.start(1, newer, SOURCE))
        self.end()
        self.assertEqual({"state": "working"}, self.work.start(2, older, SOURCE))
        self.assertEqual(older, self.read("ticket.md"))
        self.assertEqual(2, len(self.claude.said))

    def test_refuses_another_number_while_one_is_open(self):
        self.work.start(8519, TICKET, SOURCE)
        with self.assertRaises(work.Busy) as refused:
            self.work.start(8520, "other", SOURCE)
        self.assertIn("8519", str(refused.exception))
        self.assertEqual(TICKET, self.read("ticket.md"))

    def test_gives_the_code_run_open_while_another_run_is_open(self):
        self.work.start(8519, TICKET, SOURCE)
        with self.assertRaises(work.Busy) as refused:
            self.work.start(8520, "other", SOURCE)
        self.assertEqual("RUN_OPEN", refused.exception.code)

    def test_gives_the_code_run_replaced_to_a_run_that_a_later_ticket_replaced(self):
        self.claude.starts = False
        self.work.start(8519, TICKET, SOURCE)
        self.claude.starts = True
        self.work.start(8520, "next", archive({"new": "x"}))
        self.end()
        with self.assertRaises(work.Busy) as refused:
            self.work.start(8519, TICKET, SOURCE)
        self.assertEqual("RUN_REPLACED", refused.exception.code)

    def test_gives_the_code_run_taken_to_a_number_below_a_taken_one(self):
        self.work.start(8520, TICKET, SOURCE)
        self.end()
        with self.assertRaises(work.Busy) as refused:
            self.work.start(8519, "older", SOURCE)
        self.assertEqual("RUN_TAKEN", refused.exception.code)

    def test_takes_the_next_ticket_over_a_closed_run_once_claude_waits(self):
        self.work.start(8519, TICKET, SOURCE)
        self.claude.works = False
        self.assertEqual({"state": "closed"}, self.work.close(8519))
        self.assertEqual({"state": "working"}, self.work.start(8520, "next", SOURCE))
        self.assertEqual("next", self.read("ticket.md"))
        self.assertEqual(2, len(self.claude.said))

    def test_refuses_the_next_ticket_over_a_closed_run_while_claude_does_not_wait(self):
        self.work.start(8519, TICKET, SOURCE)
        self.work.close(8519)
        self.claude.waits = False
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, "next", SOURCE)
        self.assertEqual(TICKET, self.read("ticket.md"))
        self.claude.waits = True
        self.assertEqual({"state": "working"}, self.work.start(8520, "next", SOURCE))

    def test_keeps_the_close_of_a_run_over_a_restart(self):
        self.work.start(8519, TICKET, SOURCE)
        self.work.close(8519)
        self.restart()
        self.assertEqual({"state": "working"}, self.work.start(8520, "next", SOURCE))

    def test_closes_no_run_that_is_not_the_open_one(self):
        self.work.start(8519, TICKET, SOURCE)
        with self.assertRaises(work.Replaced):
            self.work.close(8520)
        self.assertEqual(TICKET, self.read("ticket.md"))

    def test_replaces_the_source_and_the_marker_for_a_new_number_after_an_end(self):
        self.work.start(8519, TICKET, SOURCE)
        os.mkdir(self.path("source", "locked"))
        open(self.path("source", "locked", "file"), "w").close()
        os.chmod(self.path("source", "locked"), 0o500)
        self.end()
        self.assertEqual({"state": "working"}, self.work.start(8520, "next", archive({"new": "x"})))
        self.assertEqual(["new"], self.git("ls-files").split())
        self.assertFalse(os.path.exists(self.path("done")))

    def test_types_nothing_again_when_work_that_looked_not_started_did_start(self):
        for sign, state in ((self.end, "ended"), (lambda: open(self.path("source", "new"), "w").close(), "working")):
            with self.subTest(state=state):
                self.setUp()
                self.claude.starts = False
                self.work.start(8519, TICKET, SOURCE)
                sign()
                self.claude.starts = True
                self.assertEqual({"state": state}, self.work.start(8519, TICKET, SOURCE))
                self.assertEqual(1, len(self.claude.said))

    def test_sees_a_commit_of_the_agent_as_a_start(self):
        self.claude.starts = False
        self.work.start(8519, TICKET, SOURCE)
        self.git("commit", "--allow-empty", "--quiet", "-m", "work")
        with self.assertRaises(work.Busy):
            self.work.start(8520, "other", SOURCE)

    def test_keeps_the_last_ticket_when_a_dialog_opens_before_the_sentence(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()

        def opens(sentence):
            raise claude_input.NotWaiting("A dialog opened.", "OPEN_DIALOG")

        self.claude.say = opens
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, "other", archive({"other": "x"}))
        self.assertEqual(TICKET, self.read("ticket.md"))
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))

    def test_keeps_the_ticket_and_the_taken_numbers_over_a_restart(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()
        self.restart()
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))
        self.work.start(8520, "next", archive({"new": "x"}))
        self.end()
        self.restart()
        with self.assertRaises(work.Busy):
            self.work.start(8519, TICKET, SOURCE)
        self.assertEqual("next", self.read("ticket.md"))
        self.assertEqual(2, len(self.claude.said))

    def test_takes_a_sentence_that_a_restart_cut_off_as_not_started_until_a_start_shows(self):
        class Killed(BaseException):
            pass

        def killed(sentence):
            raise Killed()

        for shows, said in ((False, 1), (True, 0)):
            with self.subTest(shows=shows):
                self.setUp()
                self.claude.say = killed
                with self.assertRaises(Killed):
                    self.work.start(8519, TICKET, SOURCE)
                del self.claude.say
                if shows:
                    self.end()
                self.restart()
                self.assertEqual({"state": "ended" if shows else "working"}, self.work.start(8519, TICKET, SOURCE))
                self.assertEqual(said, len(self.claude.said))

    def test_takes_no_ticket_again_that_a_later_one_replaced_before_it_started(self):
        self.claude.starts = False
        self.work.start(8519, TICKET, SOURCE)
        self.claude.starts = True
        self.work.start(8520, "next", archive({"new": "x"}))
        self.end()
        with self.assertRaises(work.Busy) as refused:
            self.work.start(8519, TICKET, SOURCE)
        self.assertIn("A later ticket replaced run number 8519", str(refused.exception))
        self.assertEqual("next", self.read("ticket.md"))

    def test_starts_no_ticket_a_second_time_when_a_late_request_arrives(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()
        self.work.start(8520, "next", archive({"new": "x"}))
        for ended in (False, True):
            with self.subTest(ended=ended):
                if ended:
                    self.end()
                with self.assertRaises(work.Busy) as refused:
                    self.work.start(8519, TICKET, SOURCE)
                self.assertIn("replaced run number 8519" if ended else "8520", str(refused.exception))
        self.assertEqual("next", self.read("ticket.md"))
        self.assertEqual(2, len(self.claude.said))

    def test_takes_the_next_ticket_after_a_stop_at_each_step_of_the_change(self):
        for step in (1, 2, 3, 4):
            with self.subTest(step=step):
                self.setUp()
                self.work.start(8519, TICKET, SOURCE)
                self.end()
                with self.assertRaises(Killed), self.fail_at(step, Killed()):
                    self.work.start(8520, "next", archive({"new": "x"}))
                self.restart()
                self.assert_ticket_and_source_belong_together()
                self.assertEqual({"state": "working"}, self.work.start(8520, "next", archive({"new": "x"})))
                self.assertEqual("next", self.read("ticket.md"))

    def test_keeps_the_last_ticket_when_the_disk_fails_before_the_next_one_is_in_place(self):
        for step in (1, 2, 3):
            with self.subTest(step=step):
                self.setUp()
                self.work.start(8519, TICKET, SOURCE)
                self.end()
                with self.assertRaises(OSError), self.fail_at(step, OSError(errno.ENOSPC, "no space")):
                    self.work.start(8520, "next", archive({"new": "x"}))
                self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))
                self.assertEqual({"state": "working"}, self.work.start(8520, "next", archive({"new": "x"})))

    def test_keeps_ticket_and_source_together_after_a_stop_while_it_takes_a_ticket_back(self):
        for step in (1, 2):
            with self.subTest(step=step):
                self.setUp()
                self.work.start(8519, TICKET, SOURCE)
                self.end()
                stop = self.fail_at(step, Killed())

                def opens(sentence):
                    stop.start()
                    raise claude_input.NotWaiting("A dialog opened.", "OPEN_DIALOG")

                self.claude.say = opens
                with self.assertRaises(Killed):
                    self.work.start(8520, "next", archive({"new": "x"}))
                stop.stop()
                del self.claude.say
                self.restart()
                self.assert_ticket_and_source_belong_together()

    def test_takes_no_replaced_ticket_after_a_stop_while_it_types_the_next_one(self):
        self.claude.starts = False
        self.work.start(8519, TICKET, SOURCE)

        def killed(sentence):
            raise Killed()

        self.claude.say = killed
        with self.assertRaises(Killed):
            self.work.start(8520, "next", archive({"new": "x"}))
        del self.claude.say
        self.claude.starts = True
        self.restart()

        with self.assertRaises(work.Busy):
            self.work.start(8519, TICKET, SOURCE)
        self.assertEqual("next", self.read("ticket.md"))

    def test_takes_a_ticket_again_when_the_next_one_was_not_typed(self):
        self.claude.starts = False
        self.work.start(8519, TICKET, SOURCE)

        def opens(sentence):
            raise claude_input.NotWaiting("A dialog opened.", "OPEN_DIALOG")

        self.claude.say = opens
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, "next", archive({"new": "x"}))
        del self.claude.say
        self.claude.starts = True
        self.restart()

        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))

    def test_refuses_an_archive_that_it_cannot_unpack_and_types_nothing(self):
        outside = members(("top/../../outside", FILE))
        folders = members(("top/empty/", FOLDER))
        for broken in (b"not a zip", SOURCE[:40], outside, archive({}), folders):
            with self.subTest(broken=broken[:20]), self.assertRaises(work.BadSource):
                self.work.start(8519, TICKET, broken)
        self.assertEqual([], self.claude.said)
        self.assertFalse(os.path.exists(os.path.join(self.home.name, "outside")))

    def test_takes_plain_files_and_folder_entries(self):
        source = members(("top/docs/", FOLDER), ("top/docs/a.md", FILE), ("top/empty/", FOLDER))

        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, source))
        self.assertEqual("", self.read("source", "docs", "a.md"))
        self.assertTrue(os.path.isdir(self.path("source", "empty")))


class ReadWorkTest(WorkCase):
    def setUp(self):
        super().setUp()
        self.work.start(8519, TICKET, SOURCE)

    def write(self, name, content):
        with open(self.path("source", name), "wb") as file:
            file.write(content)

    def changes(self):
        self.end()
        result = self.work.read(8519)
        self.assertEqual("ended", result["state"])
        return {change.pop("path"): change for change in result["changes"]}

    def written(self, content, mode="100644"):
        return {"mode": mode, "content": base64.b64encode(content).decode()}

    def test_holds_no_work_of_another_number(self):
        self.assertIsNone(self.work.read(8520))

    def test_refuses_a_read_of_an_older_number_with_the_same_next_step_as_a_start(self):
        with self.assertRaises(work.Replaced) as refused:
            self.work.read(8000)

        self.assertIn("a new agent sandbox", str(refused.exception))
        self.assertIn("above 8519", str(refused.exception))

    def test_gives_the_result_after_a_stopped_git_left_its_lock(self):
        self.write("README.md", b"new\n")
        open(self.path("changes.index.lock"), "w").close()

        self.assertEqual(["README.md"], list(self.changes()))

    def test_says_that_a_later_ticket_replaced_the_one_that_it_is_asked_for(self):
        self.end()
        self.work.start(8520, "next", archive({"new": "x"}))

        with self.assertRaises(work.Replaced) as gone:
            self.work.read(8519)

        self.assertIn("A later ticket replaced run number 8519", str(gone.exception))
        self.assertNotIn("PUT", str(gone.exception))

    def test_keeps_the_result_of_the_last_ticket_when_a_dialog_opens_before_the_sentence(self):
        self.end()

        def opens(sentence):
            raise claude_input.NotWaiting("A dialog opened.", "OPEN_DIALOG")

        self.claude.say = opens
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, TICKET, SOURCE)
        self.assertIsNone(self.work.read(8520))
        self.assertEqual({}, self.changes())

    def test_numbers_each_new_wait_for_the_owner_and_never_twice(self):
        seen = []
        for works in (True, False, False, True, False):
            self.claude.works = works
            seen.append(self.work.read(8519))
        working, first, second = {"state": "working"}, {"state": "waiting", "wait": 1}, {"state": "waiting", "wait": 2}
        self.assertEqual([working, first, first, working, second], seen)
        self.end()
        self.work.start(8520, TICKET, SOURCE)
        self.assertEqual({"state": "waiting", "wait": 3}, self.work.read(8520))

    def test_says_why_a_ticket_did_not_start_while_nothing_shows_a_start(self):
        self.end()
        self.claude.starts = False
        self.work.start(8520, TICKET, SOURCE)
        said = self.work.read(8520)
        self.assertEqual("notStarted", said["state"])
        self.assertIn("read terminal main", said["error"])

    def test_gives_the_work_of_a_ticket_that_looked_not_started_and_did_start(self):
        self.end()
        self.claude.starts = False
        self.work.start(8520, TICKET, SOURCE)
        self.write("README.md", b"new\n")
        self.assertEqual({"state": "working"}, self.work.read(8520))
        self.end()
        self.assertEqual("ended", self.work.read(8520)["state"])

    def test_keeps_the_ended_result_when_a_new_source_is_refused(self):
        self.write("README.md", b"new\n")
        self.end()
        with self.assertRaises(work.BadSource):
            self.work.start(8520, "next", b"not a zip")
        self.assertEqual({"README.md": self.written(b"new\n")}, self.changes())

    def assert_refused(self, error, source, *parts):
        self.end()
        with self.assertRaises(error) as refused:
            self.work.start(8520, "next", source)
        for part in parts:
            self.assertIn(part, str(refused.exception))
        self.assertEqual(1, len(self.claude.said))

    def test_names_a_member_that_it_refuses_and_says_to_change_the_repository(self):
        cases = (
            ("is not a plain name", members(("top/a\x01b", FILE))),
            ("is not a plain name", members(("top/caf\u00e9", FILE))),
            ("is not a plain name", members(("top/made\nup", FILE))),
            ("is not a plain name", members(("top/a//b", FILE))),
            ("is not a plain name", members(("top/a/./b", FILE))),
            ("is not a plain name", members(("top/.git/made-up", FILE))),
            ("is not a plain name", members(("top/sub/.GIT/made-up", FILE))),
            ("is not a plain name", members(("top/.git/", FOLDER))),
            ("File name too long", members(("top/" + "n" * 300, FILE))),
            ("'a': File exists", members(("top/a", FILE), ("top/a/b", FILE))),
        )
        for cause, source in cases:
            with self.subTest(cause=cause):
                self.assert_refused(work.BadSource, source, cause, "change it in the repository", "same source fails again")

    def test_refuses_a_link_entry_and_each_other_special_entry(self):
        cases = (
            ("link", members(("top/link", LINK))),
            ("link after a file", members(("top/kept", FILE), ("top/link", LINK))),
            ("fifo", members(("top/fifo", FIFO))),
            ("character device", members(("top/device", CHAR))),
            ("socket", members(("top/socket", SOCKET))),
        )
        for kind, source in cases:
            with self.subTest(kind=kind):
                self.assert_refused(work.BadSource, source, "is no plain file and no folder", "change it in the repository")

    def test_refuses_a_dot_dot_part_and_an_absolute_path(self):
        for name in ("top/../outside", "../top/outside", "/top/outside"):
            with self.subTest(name=name):
                self.assert_refused(work.BadSource, members((name, FILE)), "is not a plain name", "change it in the repository")

    def test_refuses_a_name_that_comes_two_times_also_when_only_the_letter_case_differs(self):
        cases = (
            ("same name", members(("top/a", FILE), ("top/a", FILE))),
            ("letter case", members(("top/docs/a.md", FILE), ("top/Docs/A.md", FILE))),
            ("folder and file", members(("top/a/", FOLDER), ("top/a", FILE))),
        )
        for kind, source in cases:
            with self.subTest(kind=kind):
                self.assert_refused(work.BadSource, source, "comes two times", "change it in the repository")

    def test_refuses_a_header_that_names_another_size_than_the_content(self):
        source = archive({"made-up": "x" * 1000})
        listed = zipfile.ZipFile.infolist

        def small_headers(zipped):
            entries = listed(zipped)
            for header in entries:
                header.file_size = 1
            return entries

        with mock.patch.object(zipfile.ZipFile, "infolist", small_headers):
            self.assert_refused(work.BadSource, source, "The source is not a whole zip", "Send the archive again")

    def test_refuses_a_source_over_the_limits_of_a_source(self):
        mebibyte = 1024 * 1024
        sources = (
            ({"file%d" % index: "" for index in range(1201)}, "it holds more than 1200 files"),
            ({"made-up": "x" * (2 * mebibyte + 1)}, "is over the limit of 2 MiB"),
            ({"file%d" % index: "x" * (2 * mebibyte) for index in range(7)}, "its files are over the limit of 12 MiB in total"),
        )
        for files, cause in sources:
            with self.subTest(cause=cause):
                self.assert_refused(work.BadSource, archive(files), cause, "same source fails again")

    def test_takes_a_source_at_the_limits_of_a_source(self):
        mebibyte = 1024 * 1024
        files = {"file%d" % index: "x" * (2 * mebibyte) for index in range(6)}
        files.update({"empty%d" % index: "" for index in range(1194)})
        self.end()

        self.assertEqual({"state": "working"}, self.work.start(8520, "next", archive(files)))

    def test_takes_a_source_at_the_limits_of_a_result(self):
        mebibyte = 1024 * 1024
        files = {"file%d" % index: "x" * mebibyte for index in range(5)}
        files.update({"empty%d" % index: "" for index in range(195)})
        self.end()

        self.assertEqual({"state": "working"}, self.work.start(8520, "next", archive(files)))

    def test_takes_no_number_that_is_not_higher_than_each_one_before(self):
        self.end()
        for restarted in (False, True):
            with self.subTest(restarted=restarted):
                if restarted:
                    self.restart()
                with self.assertRaises(work.Busy) as refused:
                    self.work.start(8000, "made-up", SOURCE)
                self.assertIn("a new agent sandbox", str(refused.exception))
                self.assertIn("above 8519", str(refused.exception))
        self.assertEqual(TICKET, self.read("ticket.md"))
        self.assertEqual(1, len(self.claude.said))

    def test_asks_for_the_archive_again_only_when_it_is_broken(self):
        for broken in (b"not a zip", SOURCE[:40]):
            with self.subTest(broken=broken[:20]):
                self.assert_refused(work.BadSource, broken, "Send the archive again")
        self.assert_refused(work.BadSource, archive({}), "same source fails again")

    def test_says_why_git_cannot_commit_the_source_and_when_a_retry_helps(self):
        unreadable = archive({".gitattributes": "*.t working-tree-encoding=NOPE\n", "a.t": "x"})
        parts = ("change it in the repository", "same source fails again", "then call again")
        self.assert_refused(work.BaseFailed, unreadable, "failed to encode", *parts)
        with mock.patch.object(work, "git", side_effect=subprocess.TimeoutExpired("git add", 120)):
            self.assert_refused(work.BaseFailed, SOURCE, "timed out", *parts)

    def test_counts_no_wait_when_the_state_of_claude_code_cannot_be_read(self):
        def hung():
            raise claude_input.HcFailed("hc did not answer")

        self.claude.is_working = hung
        with self.assertRaises(claude_input.HcFailed):
            self.work.read(8519)
        self.claude.is_working = lambda: False
        self.assertEqual({"state": "waiting", "wait": 1}, self.work.read(8519))

    def test_gives_no_change_for_an_untouched_source(self):
        self.assertEqual({}, self.changes())

    def test_gives_each_change_since_the_base_commit_also_after_the_agent_commits(self):
        self.write("README.md", b"new\n")
        self.git("commit", "--quiet", "--all", "--message", "work")
        self.write("added.sh", b"\x00\xff")
        os.chmod(self.path("source", "added.sh"), 0o755)
        os.remove(self.path("source", "bin", "run.sh"))
        self.assertEqual(
            {"README.md": self.written(b"new\n"), "added.sh": self.written(b"\x00\xff", "100755"), "bin/run.sh": {"deleted": True}},
            self.changes(),
        )

    def test_gives_a_change_of_an_ignored_file_of_the_source_and_no_new_ignored_file(self):
        self.write("kept.log", b"changed\n")
        self.write("build.log", b"output\n")
        self.assertEqual({"kept.log": self.written(b"changed\n")}, self.changes())

    def test_reports_a_link_and_a_repository_inside_and_follows_neither(self):
        os.symlink("/etc/hostname", self.path("source", "link"))
        inner = self.path("source", "inner")
        subprocess.run(["git", "init", "--quiet", inner], check=True)
        self.git("-C", inner, "-c", "user.name=a", "-c", "user.email=a@b.invalid", "commit", "-qm", "x", "--allow-empty")
        self.assertEqual({"link": self.written(b"/etc/hostname", "120000"), "inner": self.written(b"", "160000")}, self.changes())

    def test_gives_the_same_changes_after_the_end_whatever_happens_to_the_source(self):
        self.write("README.md", b"new\n")
        self.end()
        first = self.work.read(8519)
        self.write("README.md", b"later\n")
        self.assertEqual(first, self.work.read(8519))

    def test_gives_no_file_of_a_result_over_a_limit_and_names_the_limit(self):
        def many():
            for index in range(201):
                self.write("file%d" % index, b"")

        def one_large():
            self.write("large", bytes(1024 * 1024 + 1))

        def large_in_total():
            for index in range(6):
                self.write("file%d" % index, bytes([index]) * (1000 * 1000))

        limits = (
            (many, "201 files, over the limit of 200", "Split the ticket"),
            (one_large, "'large' is over the limit of 1 MiB", "Give a new ticket that makes no file over the limit"),
            (large_in_total, "over the limit of 5 MiB", "Split the ticket"),
        )
        for number, (fill, why, then) in enumerate(limits, 8520):
            with self.subTest(fill=fill.__name__):
                fill()
                self.end()
                said = self.work.read(number - 1)
                self.assertEqual(["state", "error"], list(said))
                self.assertEqual("tooLarge", said["state"])
                self.assertIn(why, said["error"])
                self.assertIn(then, said["error"])
                self.work.start(number, TICKET, SOURCE)

    def test_names_the_limit_of_an_answer_that_is_too_large(self):
        self.write("README.md", b"new\n")
        self.end()
        with mock.patch.object(work, "ANSWER_LIMIT", 10):
            said = self.work.read(8519)
        self.assertEqual("tooLarge", said["state"])
        self.assertIn("The answer is over the limit", said["error"])

    def test_names_a_file_name_that_is_not_utf_8(self):
        with open(os.path.join(os.fsencode(self.path("source")), b"caf\xe9"), "wb"):
            pass
        self.end()
        said = self.work.read(8519)
        self.assertEqual("unreadable", said["state"])
        self.assertIn("caf\\xe9", said["error"])
        self.assertIn("Rename the file in the repository", said["error"])
        self.assertIn("give a new ticket", said["error"])

    def test_gives_the_same_result_and_wait_number_after_a_restart(self):
        self.claude.works = False
        self.assertEqual({"state": "waiting", "wait": 1}, self.work.read(8519))
        self.restart()
        self.assertEqual({"state": "waiting", "wait": 1}, self.work.read(8519))
        self.write("README.md", b"new\n")
        self.end()
        first = self.work.read(8519)
        self.write("README.md", b"later\n")
        self.restart()
        self.assertEqual(first, self.work.read(8519))


class DocsSourceTest(WorkCase):
    def setUp(self):
        super().setUp()
        self.work.start(8519, TICKET, archive({"docs/guide.md": "guide\n", "docs/api.md": "api\n"}))

    def test_lists_no_file_outside_the_source_as_deleted(self):
        os.remove(self.path("source", "docs", "guide.md"))
        os.remove(self.path("ticket.md"))
        self.end()

        result = self.work.read(8519)
        deleted = [change["path"] for change in result["changes"] if change.get("deleted")]

        self.assertEqual("ended", result["state"])
        self.assertEqual(["docs/guide.md"], deleted)


class UnreadableRecordTest(WorkCase):
    def setUp(self):
        super().setUp()
        self.work.start(8519, TICKET, SOURCE)
        self.record = self.path("state.json")
        with open(self.record) as file:
            self.kept = json.load(file)

    def stored(self, text):
        with open(self.record, "w") as file:
            file.write(text)
        self.restart()

    def assert_says(self, cause):
        for call in (lambda: self.work.read(8519), lambda: self.work.start(8520, "next", SOURCE)):
            with self.assertRaises(work.Damaged) as refused:
                call()
            self.assertIn(cause, str(refused.exception))
            self.assertIn("move ~/ticket and any ~/ticket.last away", str(refused.exception))
        self.assertEqual(TICKET, self.read("ticket.md"))
        self.assertEqual(1, len(self.claude.said))

    def test_says_why_it_cannot_read_a_record_and_changes_nothing(self):
        missing = {name: value for name, value in self.kept.items() if name != "started"}
        causes = (
            ('{"number": 8519', "Expecting"),
            ("[1]", "no value 'number'"),
            (json.dumps(missing), "no value 'started'"),
            (json.dumps({**self.kept, "number": "8519"}), "'number' has the wrong type"),
            (json.dumps({**self.kept, "waits": True}), "'waits' has the wrong type"),
            (json.dumps({**self.kept, "started": ["8519"]}), "'started' has the wrong type"),
            (json.dumps({**self.kept, "state": "gone"}), "'state' is not known"),
            ("[" * 100000, "recursion"),
        )
        for text, cause in causes:
            with self.subTest(cause=cause):
                self.stored(text)
                self.assert_says(cause)
                self.assertEqual(text, self.read("state.json"))

    def test_waits_for_no_record_that_is_not_a_plain_file(self):
        for put in (os.mkdir, os.mkfifo):
            with self.subTest(put=put.__name__):
                self.setUp()
                os.remove(self.record)
                put(self.record)
                restarted = threading.Thread(target=self.restart, daemon=True)
                restarted.start()
                restarted.join(10)
                self.assertFalse(restarted.is_alive())
                self.assert_says("no plain file")

    def test_takes_a_folder_with_no_record_as_unreadable(self):
        os.remove(self.record)
        self.restart()
        self.assert_says("no plain file")

    def test_reads_no_record_over_its_limit(self):
        with mock.patch.object(work, "RECORD_LIMIT", 10):
            self.restart()
            self.assert_says("over the limit")

    def test_takes_only_the_names_that_it_keeps(self):
        self.stored(json.dumps({**self.kept, "folder": "/nowhere", "claude": None, "lock": 1}))
        self.end()
        self.assertEqual("ended", self.work.read(8519)["state"])

    def test_reads_a_repaired_record_at_the_next_call(self):
        self.stored("{")
        with open(self.record, "w") as file:
            json.dump(self.kept, file)
        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))

    def test_starts_the_next_ticket_after_the_folder_is_moved_away(self):
        self.stored("{")
        os.rename(self.folder, self.folder + ".kept")
        self.assertEqual({"state": "working"}, self.work.start(8520, "next", SOURCE))

    def test_says_why_it_cannot_put_the_last_folder_back(self):
        os.rename(self.folder, self.folder + ".last")
        os.chmod(self.home.name, 0o500)
        self.addCleanup(os.chmod, self.home.name, 0o700)
        self.restart()
        with self.assertRaises(work.Damaged) as refused:
            self.work.read(8519)
        self.assertIn("Permission denied", str(refused.exception))

    def start_the_relay(self):
        with mock.patch.dict(os.environ, {"HOME": self.home.name}):
            server = relay.server(("127.0.0.1", 0), "hc")
        server.server_close()

    def test_lets_the_relay_start(self):
        for text, mode in (("{", 0o600), ("5", 0o600), ("[" * 100000, 0o600), ("{}", 0)):
            with self.subTest(text=text[:2], mode=mode):
                self.stored(text)
                os.chmod(self.record, mode)
                self.addCleanup(os.chmod, self.record, 0o600)
                self.start_the_relay()
                self.restart()
                with self.assertRaises(work.Damaged):
                    self.work.read(8519)
                os.chmod(self.record, 0o600)

    def test_lets_the_relay_start_when_the_record_exhausts_the_memory(self):
        with mock.patch.object(work.json, "load", side_effect=MemoryError()):
            self.start_the_relay()
            self.restart()
            with self.assertRaisesRegex(work.Damaged, "ticket: MemoryError"):
                self.work.read(8519)

    def test_calls_no_defect_of_its_own_an_unreadable_record(self):
        with mock.patch.object(work.json, "load", side_effect=AttributeError("a defect")):
            with self.assertRaisesRegex(AttributeError, "a defect"):
                self.restart()


class AfterAnEffectTest(WorkCase):
    def setUp(self):
        super().setUp()
        self.work.start(8519, TICKET, SOURCE)

    def fail_after_the_sentence(self, module, name):
        broken = mock.patch.object(module, name, side_effect=OSError(errno.ENOSPC, "No space left on device"))
        self.addCleanup(broken.stop)
        say = self.claude.say

        def typed(sentence):
            broken.start()
            say(sentence)

        self.claude.say = typed
        return broken

    def test_answers_that_the_work_started_when_the_disk_fails_after_the_sentence(self):
        for module, name in ((work.os, "replace"), (work.shutil, "rmtree")):
            with self.subTest(fails=name):
                self.setUp()
                self.end()
                broken = self.fail_after_the_sentence(module, name)
                self.assertEqual({"state": "working"}, self.work.start(8520, "next", SOURCE))
                broken.stop()
                self.assertEqual({"state": "working"}, self.work.read(8520))

    def test_answers_that_a_seen_start_ended_when_the_record_cannot_be_saved(self):
        self.claude.starts = False
        self.end()
        self.work.start(8520, "next", SOURCE)
        self.end()
        with mock.patch.object(work.os, "replace", side_effect=OSError(errno.ENOSPC, "No space")):
            self.assertEqual({"state": "ended"}, self.work.start(8520, "next", SOURCE))

    def test_says_that_claude_code_does_not_wait_when_the_cleanup_after_that_fails(self):
        self.end()
        broken = self.fail_after_the_sentence(work.shutil, "rmtree")
        self.claude.waits = True
        say = self.claude.say

        def dialog(sentence):
            self.claude.waits = False
            say(sentence)

        self.claude.say = dialog
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, "next", SOURCE)
        broken.stop()
        self.assertEqual("ended", self.work.read(8519)["state"])

    def test_takes_the_next_tickets_when_an_old_source_holds_a_folder_with_no_rights(self):
        outside = os.path.join(self.home.name, "outside")
        os.mkdir(outside, 0o500)
        os.makedirs(self.path("source", "locked", "deeper", "empty"))
        os.symlink(outside, self.path("source", "out"))
        os.chmod(self.path("source", "locked", "deeper"), 0o400)
        os.chmod(self.path("source", "locked"), 0)
        for number in (8520, 8521):
            self.end()
            self.assertEqual({"state": "working"}, self.work.start(number, "next", SOURCE))
        self.assertFalse(os.path.lexists(self.folder + ".last"))
        self.assertEqual(0o500, os.stat(outside).st_mode & 0o777)


    def disk_that_takes_no_record(self):
        return mock.patch.object(work.os, "replace", side_effect=OSError(errno.ENOSPC, "No space left on device"))

    def write_in_the_source(self, text):
        with open(self.path("source", "README.md"), "w") as file:
            file.write(text)

    def test_keeps_the_result_that_it_gives_over_a_restart_after_a_save_that_failed(self):
        self.write_in_the_source("first\n")
        self.end()
        with self.disk_that_takes_no_record(), self.assertRaises(OSError):
            self.work.read(8519)
        self.write_in_the_source("second\n")
        given = self.work.read(8519)
        self.write_in_the_source("third\n")
        self.restart()
        self.assertEqual(given, self.work.read(8519))

    def test_numbers_each_wait_once_after_a_save_that_failed(self):
        self.claude.works = False
        with self.disk_that_takes_no_record(), self.assertRaises(OSError):
            self.work.read(8519)
        self.assertEqual({"state": "waiting", "wait": 1}, self.work.read(8519))
        self.restart()
        for self.claude.works in (True, False):
            said = self.work.read(8519)
        self.assertEqual({"state": "waiting", "wait": 2}, said)

    def test_removes_an_old_source_with_a_path_over_the_limit_of_a_path(self):
        handle = os.open(self.path("source"), os.O_RDONLY)
        for _ in range(100):
            os.mkdir("d" * 50, dir_fd=handle)
            below = os.open("d" * 50, os.O_RDONLY, dir_fd=handle)
            os.close(handle)
            handle = below
        os.close(handle)
        self.end()
        self.work.start(8520, "next", SOURCE)
        self.assertFalse(os.path.lexists(self.folder + ".last"))


class Started:
    def __init__(self):
        self.answer = "working"
        self.started = []

    def read(self, number):
        if isinstance(self.answer, BaseException):
            raise self.answer
        return self.answer

    def start(self, number, ticket, archive):
        self.started.append((number, ticket, archive))
        if isinstance(self.answer, BaseException):
            raise self.answer
        return self.answer


class PutWorkTest(unittest.TestCase):
    def setUp(self):
        self.work = Started()
        server = relay.server(("127.0.0.1", 0), "hc", self.work)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.base = "http://127.0.0.1:%d" % server.server_address[1]

    def put(self, path="/work/8519", body=None):
        if body is None:
            body = json.dumps({"ticket": TICKET, "source": base64.b64encode(SOURCE).decode()}).encode()
        request = urllib.request.Request(self.base + path, data=body, method="PUT")
        try:
            with urllib.request.urlopen(request, timeout=10) as answer:
                return answer.status, json.load(answer)
        except urllib.error.HTTPError as refused:
            with refused:
                return refused.code, json.load(refused)

    def test_gives_the_number_the_text_and_the_source_to_the_work_and_answers_what_it_says(self):
        for said in ({"state": "working"}, {"state": "notStarted", "error": "why"}):
            self.work.answer = said
            self.assertEqual((200, said), self.put())
        self.assertEqual((8519, TICKET, SOURCE), self.work.started[0])

    def test_answers_why_it_started_nothing(self):
        causes = (
            (409, work.Busy("The work of run number 1 is open.", "RUN_OPEN"), {"error": "The work of run number 1 is open.", "code": "RUN_OPEN"}),
            (409, claude_input.NotWaiting("No Claude Code waits.", "NO_CLAUDE_CODE"), {"error": "No Claude Code waits.", "code": "NO_CLAUDE_CODE"}),
            (400, work.BadSource("The source holds no file."), {"error": "The source holds no file."}),
            (500, work.BaseFailed("git cannot make the base commit."), {"error": "git cannot make the base commit."}),
        )
        for status, cause, body in causes:
            with self.subTest(cause=cause):
                self.work.answer = cause
                self.assertEqual((status, body), self.put())

    def test_says_to_free_the_disk_when_the_disk_cannot_take_the_source(self):
        for code in (errno.ENOSPC, errno.EDQUOT, errno.EROFS):
            with self.subTest(code=errno.errorcode[code]):
                self.work.answer = OSError(code, os.strerror(code))
                status, answer = self.put()
                self.assertEqual(500, status)
                self.assertIn(os.strerror(code), answer["error"])
                self.assertIn("Free the disk", answer["error"])

    def test_names_any_other_cause_as_it_is(self):
        causes = (OSError("git commit exited 1: nothing"), FileNotFoundError(errno.ENOENT, "No such file", "hc"), subprocess.TimeoutExpired("git", 120))
        for cause in causes:
            with self.subTest(cause=cause):
                self.work.answer = cause
                status, answer = self.put()
                self.assertEqual(500, status)
                self.assertIn(str(cause), answer["error"])
                self.assertIn("~/ticket, then call again", answer["error"])
                self.assertNotIn("disk", answer["error"])

    def test_refuses_a_request_that_is_not_work_and_gives_nothing_to_the_work(self):
        whole = {"ticket": "text", "source": "eA=="}
        bodies = [b"not json", b"[]", json.dumps({**whole, "ticket": 1}).encode()]
        bodies += [json.dumps({**whole, "source": source}).encode() for source in ("!", 1, None)]
        bodies += [json.dumps({"ticket": "text"}).encode(), b'{"ticket": "\\ud800", "source": "eA=="}']
        for body in bodies:
            with self.subTest(body=body):
                status, answer = self.put(body=body)
                self.assertEqual(400, status)
                self.assertIn("PUT /work/<number>", answer["error"])
        for path in ("/work/0", "/work/x", "/work/1/more", "/commands"):
            with self.subTest(path=path):
                self.assertEqual(400, self.put(path=path, body=json.dumps(whole).encode())[0])
        self.assertEqual([], self.work.started)

    def get(self, path="/work/8519"):
        try:
            with urllib.request.urlopen(self.base + path, timeout=10) as answer:
                return answer.status, json.load(answer)
        except urllib.error.HTTPError as refused:
            with refused:
                return refused.code, json.load(refused)

    def test_gives_out_the_state_that_the_work_reads(self):
        self.work.answer = {"state": "ended", "changes": []}
        self.assertEqual((200, {"state": "ended", "changes": []}), self.get())

    def test_says_how_to_start_work_that_it_does_not_hold(self):
        self.work.answer = None
        status, answer = self.get("/work/7")
        self.assertEqual(404, status)
        self.assertIn("PUT /work/7", answer["error"])

    def test_answers_a_record_that_it_cannot_read_with_the_cause(self):
        self.work.answer = work.Damaged("The relay cannot read the record of the ticket: no JSON.")
        for status, answer in (self.put(), self.get()):
            self.assertEqual(500, status)
            self.assertEqual({"error": "The relay cannot read the record of the ticket: no JSON."}, answer)

    def test_answers_each_error_that_it_did_not_expect_and_logs_it(self):
        self.work.answer = KeyError("odd")
        for call in (self.put, self.get):
            with self.subTest(call=call.__name__), mock.patch.object(sys, "stderr", io.StringIO()) as log:
                status, answer = call()
                self.assertEqual(500, status)
                for part in ("KeyError: 'odd'", "defect", "read terminal main before another call"):
                    self.assertIn(part, answer["error"])
                self.assertIn("Traceback", log.getvalue())

    def test_takes_a_body_that_it_cannot_parse_as_a_wrong_body(self):
        status, answer = self.put(body=b"[" * 200000)
        self.assertEqual(400, status)
        self.assertIn("PUT /work/<number>", answer["error"])

    def test_says_why_a_replaced_ticket_has_no_result(self):
        self.work.answer = work.Replaced("A later ticket replaced run number 8519. Drop this request.")

        self.assertEqual((404, {"error": "A later ticket replaced run number 8519. Drop this request."}), self.get())

    def test_says_to_call_again_when_it_cannot_read_the_result(self):
        self.work.answer = OSError("git add exited 128")
        status, answer = self.get()
        self.assertEqual(500, status)
        self.assertIn("git add exited 128", answer["error"])
        self.assertIn("Remove the cause that it names, under ~/ticket, then call again", answer["error"])

    def test_says_to_free_the_disk_when_the_disk_cannot_take_the_result(self):
        for code in (errno.ENOSPC, errno.EDQUOT, errno.EROFS):
            with self.subTest(code=errno.errorcode[code]):
                self.work.answer = OSError(code, os.strerror(code))
                status, answer = self.get()
                self.assertEqual(500, status)
                self.assertIn(os.strerror(code), answer["error"])
                self.assertIn("Free the disk of the sandbox, then call again", answer["error"])

    def test_names_the_hc_failure_and_how_to_fix_it(self):
        self.work.answer = claude_input.HcFailed("hc get main --json failed with exit code 1: no server")
        status, answer = self.get()
        self.assertEqual(500, status)
        self.assertIn("exit code 1: no server", answer["error"])
        self.assertIn("hc server status", answer["error"])

    def test_takes_a_source_over_the_limit_of_a_command_and_refuses_one_over_its_own(self):
        large = json.dumps({"ticket": "text", "source": "A" * 1000000}).encode()
        self.assertEqual(200, self.put(body=large)[0])
        with mock.patch.object(relay, "WORK_LIMIT", 100):
            status, answer = self.put()
        self.assertEqual(413, status)
        self.assertIn("100 bytes", answer["error"])
        self.assertIn("A larger source fails again", answer["error"])


if __name__ == "__main__":
    unittest.main()
