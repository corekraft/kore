import contextlib
import io
import json
import os
import stat
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

import notices


def sandbox(name, sign_in=True):
    return {"id": name, "signIn": sign_in}


def notice(sandbox_id, message, notice_id="notice-1"):
    return {"id": notice_id, "sandboxId": sandbox_id, "message": message}


def listing(sandboxes=(), told=(), ended=()):
    return json.dumps(
        {
            "sandboxes": list(sandboxes),
            "notices": [notice(*one) for one in told],
            "ended": [{"id": name, "signedOut": signed_out} for name, signed_out in ended],
        }
    )


FAILED = "The sign-out of the agent sandbox sbx-1 failed. End its session in the account settings now."


class WatcherTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.state = os.path.join(directory.name, "state.json")
        self.now = datetime(2026, 12, 23, 10, 0, tzinfo=timezone.utc)
        self.answer = listing()
        self.inbox = []
        self.sent = []
        self.inbox_fails = False
        self.failing_sends = set()
        self.stops_in_send = set()
        self.sinks = ["first", "second"]

    def read(self):
        if self.answer is None:
            raise notices.ListUnreadable("no answer")
        return self.answer

    def append(self, line):
        if self.inbox_fails:
            raise OSError("no space")
        self.inbox.append(line)

    def sender(self, name):
        def send(line):
            if name in self.stops_in_send:
                raise KeyboardInterrupt
            if name in self.failing_sends:
                raise notices.SendFailed("no such session")
            self.sent.append((name, line))

        return name, send

    def check(self, answer="unchanged", minutes=5):
        if answer != "unchanged":
            self.answer = answer
        watcher = notices.Watcher(
            self.read,
            self.append,
            [self.sender(name) for name in self.sinks],
            self.state,
            lambda: self.now,
        )
        try:
            return watcher.check()
        finally:
            self.now += timedelta(minutes=minutes)

    def test_a_failed_sign_out_gives_exactly_one_entry(self):
        told = [("sbx-1", FAILED)]

        self.check(listing([sandbox("sbx-1")], told))
        self.check()
        self.check(listing(told=told, ended=[("sbx-1", False)]))

        self.assertEqual([f"2026-12-23T10:00:00Z agent sandbox sbx-1: {FAILED}"], self.inbox)

    def test_a_notice_that_the_service_raises_again_is_sent_again(self):
        first = ("sbx-1", FAILED, "notice-1")
        again = ("sbx-1", FAILED, "notice-2")

        self.check(listing(told=[first]))
        self.check(listing(told=[first, again]))
        self.check()

        self.assertEqual(
            [
                f"2026-12-23T10:00:00Z agent sandbox sbx-1: {FAILED}",
                f"2026-12-23T10:05:00Z agent sandbox sbx-1: {FAILED}",
            ],
            self.inbox,
        )

    def test_each_entry_goes_to_each_sink_on_one_line(self):
        self.check(listing(told=[("sbx-1", "Two\nlines.")]))

        line = "2026-12-23T10:00:00Z agent sandbox sbx-1: Two lines."
        self.assertEqual([line], self.inbox)
        self.assertEqual([("first", line), ("second", line)], self.sent)

    def test_a_failed_write_of_the_inbox_sends_nothing_and_the_next_run_writes_the_entry(self):
        self.inbox_fails = True
        with self.assertRaisesRegex(notices.InboxFailed, "no space"):
            self.check(listing(told=[("sbx-1", FAILED)]))
        self.assertEqual([], self.sent)

        self.inbox_fails = False
        self.check()

        self.assertEqual(1, len(self.inbox))

    def test_a_failed_send_is_named_and_stops_no_other_sink(self):
        self.failing_sends = {"first"}

        failed = self.check(listing(told=[("sbx-1", FAILED)]))

        self.assertEqual(["first: no such session. Check that --send names a session that runs."], failed)
        self.assertEqual(["second"], [name for name, _ in self.sent])
        self.assertEqual(1, len(self.inbox))

    def test_a_failed_send_is_sent_again_on_the_next_read_with_no_second_inbox_line(self):
        self.failing_sends = {"first"}
        self.check(listing(told=[("sbx-1", FAILED)]))
        self.failing_sends = set()

        self.assertEqual([], self.check())
        self.check()

        self.assertEqual(["second", "first"], [name for name, _ in self.sent])
        self.assertEqual(1, len(self.inbox))

    def test_an_answer_that_is_not_the_list_is_reported_with_its_cause(self):
        for answer in ["<html>", "{}"]:
            failed = self.check(answer)

            self.assertEqual(1, len(failed), failed)
            self.assertIn("not the list of agent sandboxes", failed[0])
            self.assertIn("Check the command of --list.", failed[0])

    def test_a_run_that_stops_during_a_send_writes_no_second_line_and_sends_the_rest(self):
        self.stops_in_send = {"second"}
        with self.assertRaises(KeyboardInterrupt):
            self.check(listing(told=[("sbx-1", FAILED)]))
        self.stops_in_send = set()

        self.check()

        self.assertEqual(1, len(self.inbox), self.inbox)
        self.assertEqual(["first", "second"], [name for name, _ in self.sent])

    def test_a_line_that_a_sink_never_got_goes_to_the_sink_that_replaces_it(self):
        self.failing_sends = {"first"}
        self.check(listing(told=[("sbx-1", FAILED)]))
        self.sinks = ["third", "second"]
        self.check()
        self.check()

        self.assertEqual(["second", "third"], [name for name, _ in self.sent])
        self.assertEqual(1, len(self.inbox))

    def test_only_its_user_reads_the_file_of_the_last_list(self):
        self.check(listing([sandbox("sbx-1")]))

        self.assertEqual(0o600, stat.S_IMODE(os.stat(self.state).st_mode))


class CommandLineTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.inbox = os.path.join(directory.name, "inbox.md")
        self.state = os.path.join(directory.name, "state.json")
        self.ran = []

    def run_command(self, command, **_):
        self.ran.append(command)
        answer = listing(told=[("sbx-1", FAILED)]) if command[0] == "list-it" else ""
        return notices.subprocess.CompletedProcess(command, 0, answer, "")

    def test_reads_the_list_command_and_writes_the_inbox_file_and_the_send_commands(self):
        status = notices.main(
            ["--list", "list-it now", "--inbox", self.inbox, "--state", self.state, "--send", "tell someone"],
            run=self.run_command,
        )

        self.assertEqual(0, status)
        with open(self.inbox, encoding="utf-8") as written:
            line = written.read()
        self.assertTrue(line.endswith(f"agent sandbox sbx-1: {FAILED}\n"), line)
        self.assertEqual([["list-it", "now"], ["tell", "someone", line.rstrip("\n")]], self.ran)

    def test_a_state_file_that_cannot_be_written_stops_the_run_before_the_first_line(self):
        self.assert_refuses_the_state_path(os.path.join(self.state, "in-no-directory.json"))

    def test_a_state_path_that_cannot_be_read_stops_the_run_before_the_first_line(self):
        self.assert_refuses_the_state_path(os.path.dirname(self.state))

    def assert_refuses_the_state_path(self, state):
        errors = io.StringIO()

        with contextlib.redirect_stderr(errors):
            status = notices.main(
                ["--list", "list-it", "--inbox", self.inbox, "--state", state, "--send", "tell someone"],
                run=self.run_command,
            )

        self.assertEqual(1, status)
        self.assertIn("of --state", errors.getvalue())
        self.assertIn("then run this again", errors.getvalue())
        self.assertFalse(os.path.exists(self.inbox))
        self.assertNotIn("tell", [command[0] for command in self.ran])

    def test_a_damaged_state_file_ends_with_an_error_that_names_it_and_the_fix(self):
        with open(self.state, "w", encoding="utf-8") as state:
            state.write("{")
        errors = io.StringIO()

        with contextlib.redirect_stderr(errors):
            status = notices.main(
                ["--list", "list-it", "--inbox", self.inbox, "--state", self.state], run=self.run_command
            )

        self.assertEqual(1, status)
        self.assertIn(f"The state file {self.state} is not valid", errors.getvalue())
        self.assertIn("Move it aside", errors.getvalue())


if __name__ == "__main__":
    unittest.main()
