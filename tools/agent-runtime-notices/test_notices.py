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


def listing(sandboxes=(), told=(), ended=()):
    return json.dumps(
        {
            "sandboxes": list(sandboxes),
            "notices": [
                {"id": given[0] if given else f"{name}/{message}", "sandboxId": name, "message": message}
                for name, message, *given in told
            ],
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
        self.inbox_fails_after = None
        self.failing_sends = set()
        self.stops_in_send = set()
        self.sinks = ["first", "second"]

    def read(self):
        if self.answer is None:
            raise notices.ListUnreadable("no answer")
        return self.answer

    def append(self, line):
        if self.inbox_fails or len(self.inbox) == self.inbox_fails_after:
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

    def watcher(self):
        senders = [self.sender(name) for name in self.sinks]
        return notices.Watcher(self.read, self.append, senders, self.state, lambda: self.now)

    def watch(self, minutes=5):
        try:
            return self.watcher().watch()
        finally:
            self.now += timedelta(minutes=minutes)

    def check(self, answer="unchanged", minutes=5):
        if answer != "unchanged":
            self.answer = answer
        watcher = self.watcher()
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

    def test_the_entry_of_an_unreadable_list_stays_one_line_for_any_name(self):
        self.check(listing([sandbox("sbx-1\nforged"), sandbox("sbx-2")]))
        for _ in range(5):
            self.check(None)

        self.assertIn("agent sandbox with a name that is not valid, sbx-2: ", self.inbox[-1])
        self.assertNotIn("forged", self.inbox[-1])

    def test_a_marked_sandbox_that_is_gone_with_no_recorded_sign_out_gives_one_entry(self):
        self.check(listing([sandbox("sbx-1")]))
        self.check(listing())
        self.check()

        self.assertEqual(
            [
                "2026-12-23T10:05:00Z agent sandbox sbx-1: the list no longer holds it and no sign-out is confirmed. "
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

    def test_a_lost_sandbox_whose_notice_does_not_ask_to_end_the_session_gives_its_own_entry(self):
        deleted = "The agent sandbox sbx-1 is deleted at its last end with no archive."
        self.check(listing([sandbox("sbx-1")]))
        self.check(listing(told=[("sbx-1", deleted)], ended=[("sbx-1", False)]))

        self.assertEqual(2, len(self.inbox), self.inbox)
        self.assertIn("no sign-out is confirmed", self.inbox[1])

    def test_a_line_that_a_sink_never_got_goes_to_the_sink_that_replaces_it(self):
        self.failing_sends = {"first"}
        self.check(listing(told=[("sbx-1", FAILED)]))
        self.sinks = ["third", "second"]
        self.check()
        self.check()

        self.assertEqual(["second", "third"], [name for name, _ in self.sent])
        self.assertEqual(1, len(self.inbox))

    def test_an_earlier_notice_hides_no_sandbox_that_is_gone_with_no_recorded_sign_out(self):
        self.check(listing([sandbox("sbx-1")], told=[("sbx-1", "Sign in again.")]))
        self.check(listing())

        self.assertEqual(2, len(self.inbox), self.inbox)
        self.assertIn("no sign-out is confirmed", self.inbox[1])

    def test_an_answer_that_is_not_the_list_is_reported_with_its_cause(self):
        for answer in ["<html>", listing([{"id": "sbx-1"}])]:
            failed = self.check(answer)

            self.assertEqual(1, len(failed), failed)
            self.assertIn("not the list of agent sandboxes", failed[0])
            self.assertIn("Check the command of --list.", failed[0])

    def test_a_value_of_the_list_that_is_not_true_or_false_makes_the_answer_no_list(self):
        for answer in [listing([sandbox("sbx-1", sign_in=None)]), listing(ended=[("sbx-1", "false")])]:
            failed = self.check(answer)

            self.assertIn("is not true or false", failed[0])

    def test_a_run_that_stops_between_two_lost_sandboxes_writes_neither_of_them_twice(self):
        self.check(listing([sandbox("sbx-1"), sandbox("sbx-2")]))
        self.inbox_fails_after = 1
        with self.assertRaises(notices.InboxFailed):
            self.check(listing())

        self.inbox_fails_after = None
        self.check()

        self.assertEqual(["sbx-1:", "sbx-2:"], [line.split()[3] for line in self.inbox])

    def test_a_run_that_stops_during_a_send_writes_no_second_line_and_sends_the_rest(self):
        self.stops_in_send = {"second"}
        with self.assertRaises(KeyboardInterrupt):
            self.check(listing(told=[("sbx-1", FAILED)]))
        self.stops_in_send = set()

        self.check()

        self.assertEqual(1, len(self.inbox), self.inbox)
        self.assertEqual(["first", "second"], [name for name, _ in self.sent])

    def test_a_new_notice_with_the_text_of_an_earlier_one_gives_its_own_entry(self):
        self.check(listing(told=[("sbx-1", FAILED, "n1")]))
        self.check(listing(told=[("sbx-1", FAILED, "n1"), ("sbx-1", FAILED, "n2")]))
        self.check()

        self.assertEqual(2, len(self.inbox), self.inbox)

    def test_the_watchdog_says_nothing_while_the_script_reads_also_a_list_that_fails(self):
        self.check(listing(), minutes=20)
        self.watch()
        self.check(None, minutes=20)
        self.watch()

        self.assertEqual([], self.sent)

    def test_the_watchdog_says_one_time_that_the_script_stopped_and_again_after_the_next_stop(self):
        self.check(listing(), minutes=26)
        self.watch()
        self.watch()
        self.check(minutes=26)
        self.watch()

        line = (
            "2026-12-23T10:26:00Z the script of the notices has not read the list since 2026-12-23T10:00:00Z. "
            "Start it again; until then no notice reaches the owner."
        )
        self.assertEqual([("first", line), ("second", line)], self.sent[:2])
        self.assertEqual(4, len(self.sent), self.sent)

    def test_the_watchdog_reports_a_script_that_never_read_and_sends_again_only_to_a_failed_sink(self):
        self.failing_sends = {"first"}
        failed = self.watch()
        self.failing_sends = set()
        self.watch()
        self.watch()

        self.assertEqual(["first: no such session. Check that --send names a session that runs."], failed)
        self.assertEqual(["second", "first"], [name for name, _ in self.sent])
        self.assertIn("has no record of a read of the list", self.sent[0][1])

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

    def test_the_watchdog_runs_only_its_send_commands_and_tells_owner_relay_by_default(self):
        status = notices.main(["--watchdog", "--state", self.state], run=self.run_command)

        self.assertEqual(0, status)
        self.assertEqual([["hc", "send", "owner-relay"]], [command[:3] for command in self.ran])

    def test_a_read_with_no_inbox_is_refused_and_names_the_two_ways(self):
        errors = io.StringIO()

        with contextlib.redirect_stderr(errors), self.assertRaises(SystemExit):
            notices.main(["--list", "list-it", "--state", self.state], run=self.run_command)

        self.assertIn("Give --list and --inbox, or give --watchdog.", errors.getvalue())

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
        self.assertIn("end the session of each marked agent sandbox that the list no longer holds", errors.getvalue())

    def test_a_state_file_that_cannot_be_written_ends_with_the_fix_before_the_inbox_gets_a_line(self):
        state = os.path.join(os.path.dirname(self.state), "missing", "state.json")
        errors = io.StringIO()

        with contextlib.redirect_stderr(errors):
            status = notices.main(["--list", "list-it", "--inbox", self.inbox, "--state", state], run=self.run_command)

        self.assertEqual(1, status)
        self.assertIn(f"Cannot write {state}", errors.getvalue())
        self.assertIn("Make its directory writable, then run this again.", errors.getvalue())
        self.assertFalse(os.path.exists(self.inbox))

    def test_a_command_with_a_quote_that_is_not_closed_is_refused_and_names_its_option(self):
        for option, commands in [("--list", ["--list", "list-it '"]), ("--send", ["--list", "l", "--send", 'tell "x'])]:
            errors = io.StringIO()

            with contextlib.redirect_stderr(errors), self.assertRaises(SystemExit):
                notices.main([*commands, "--inbox", self.inbox, "--state", self.state], run=self.run_command)

            self.assertIn(f"The command of {option} cannot be split", errors.getvalue())
            self.assertIn("Close each quote, then run this again.", errors.getvalue())
        self.assertEqual([], self.ran)


if __name__ == "__main__":
    unittest.main()
