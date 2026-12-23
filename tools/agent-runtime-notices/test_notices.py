import json
import os
import stat
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

import notices


def sandbox(name, sign_in=True):
    return {"id": name, "signIn": sign_in}


def listing(sandboxes=(), told=(), ended=()):
    return json.dumps(
        {
            "sandboxes": list(sandboxes),
            "notices": [{"sandboxId": name, "message": message} for name, message in told],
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
            [self.sender("first"), self.sender("second")],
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

    def test_a_restart_of_the_service_between_the_failure_and_the_read_gives_exactly_one_entry(self):
        self.check(listing([sandbox("sbx-1")]))
        self.check(None)
        self.check(listing(told=[("sbx-1", FAILED)], ended=[("sbx-1", False)]))
        self.check()

        self.assertEqual(1, len(self.inbox), self.inbox)

    def test_a_service_that_does_not_answer_gives_exactly_one_entry_after_15_minutes(self):
        self.check(listing([sandbox("sbx-1"), sandbox("sbx-2", sign_in=False)]))
        for _ in range(3):
            self.check(None)
        self.assertEqual([], self.inbox)

        for _ in range(4):
            self.check()

        self.assertEqual(
            [
                "2026-12-23T10:20:00Z agent sandbox sbx-1: the sign-out is not confirmed, because the list "
                "cannot be read. End the session in the account settings."
            ],
            self.inbox,
        )

    def test_a_marked_sandbox_that_is_gone_with_no_recorded_sign_out_gives_one_entry(self):
        self.check(listing([sandbox("sbx-1")]))
        self.check(listing())
        self.check()

        self.assertEqual(
            [
                "2026-12-23T10:05:00Z agent sandbox sbx-1: it is gone and its sign-out is not confirmed. "
                "End the session in the account settings."
            ],
            self.inbox,
        )

    def test_a_marked_sandbox_that_ended_with_its_sign_out_gives_no_entry(self):
        self.check(listing([sandbox("sbx-1")]))
        self.check(listing(ended=[("sbx-1", True)]))

        self.assertEqual([], self.inbox)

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

        self.assertEqual(["first: no such session"], failed)
        self.assertEqual(["second"], [name for name, _ in self.sent])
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


if __name__ == "__main__":
    unittest.main()
