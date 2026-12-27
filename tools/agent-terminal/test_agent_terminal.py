import json
import os
import shlex
import signal
import subprocess
import sys
import tempfile
import termios
import unittest
from unittest import mock

import agent_terminal
import terminal
from fakes import Authority, Fake, frame, play_device_flow

TOKEN = "-".join(("made", "up", "access"))
SANDBOX = "/api/v1/agent-sandboxes/sbx-1"
LONG_ID = "0f8a1c2e-5b7d-4e19-9a3c-1234567890ab"
GET = ["get", "term-7"]
STAND_IN = """#!%s
import json, os, sys, time
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, "calls"), "a") as calls:
    calls.write(json.dumps({"argv": sys.argv[1:], "env": dict(os.environ)}) + "\\n")
with open(os.path.join(here, "plan")) as file:
    plan = json.load(file)
how = plan["how"].get(sys.argv[1])
if how == "hang":
    time.sleep(30)
if how == "fail":
    sys.exit("stand-in failure")
if sys.argv[1] == "get":
    print(plan["answer"])
""" % sys.executable


def label(text):
    return ["label", "term-7", "where=" + text]


def not_set_message(terminal_id, text, error=""):
    if error:
        return 'hc did not set the label of this terminal: ' + error + '. Check that "hc get ' + terminal_id + '" works, then run this command again with --label.'
    command = " ".join(["hc", "label", terminal_id, shlex.quote("where=" + text)])
    return "hc did not set the label of this terminal. Run: " + command


def not_put_back_message(terminal_id, old_value, error=""):
    if error:
        return "hc did not put back the label of this terminal: " + error + ". Run: hc label " + terminal_id + " " + shlex.quote("where=" + old_value)
    command = " ".join(["hc", "label", terminal_id, shlex.quote("where=" + old_value)])
    return "hc did not put back the label of this terminal. Run: " + command


def ends(connection, reader):
    connection.send(terminal.ws.CLOSE)
    frame(reader)


class CommandTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.internal = Authority(cls.directory.name, "internal-ca")
        cls.public = Authority(cls.directory.name, "public-ca")
        cls.service_context = cls.internal.server_context("agents.test")
        cls.issuer_context = cls.public.server_context("localhost")

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    def setUp(self):
        self.service = Fake(self.service_context)
        self.issuer = Fake(self.issuer_context)
        self.addCleanup(self.service.close)
        self.addCleanup(self.issuer.close)
        trusted = mock.patch.dict(os.environ, {"SSL_CERT_FILE": self.public.ca})
        trusted.start()
        self.addCleanup(trusted.stop)
        play_device_flow(self.issuer, TOKEN)
        self.service.answers[SANDBOX] = [(200, {"id": "sbx-1", "signIn": True})]
        self.service.terminals = [ends]
        self.person, self.keys = os.openpty()
        self.addCleanup(os.close, self.person)
        self.addCleanup(os.close, self.keys)
        self.said = []
        stand_in = tempfile.TemporaryDirectory()
        self.addCleanup(stand_in.cleanup)
        self.hc = stand_in.name
        with open(os.path.join(self.hc, "hc"), "w") as file:
            file.write(STAND_IN)
        os.chmod(os.path.join(self.hc, "hc"), 0o755)
        self.plan()
        os.environ["PATH"] = self.hc
        for name in [name for name in os.environ if name.startswith("HC_")]:
            del os.environ[name]

    def plan(self, labels=None, answer=None, **how):
        answer = json.dumps({"labels": labels or {}}) if answer is None else answer
        with open(os.path.join(self.hc, "plan"), "w") as file:
            json.dump({"answer": answer, "how": how}, file)

    def inside_hc(self):
        os.environ["HC_TERMINAL_ID"] = "term-7"
        self.service.answers["/api/v1/agent-sandboxes/" + LONG_ID] = [(200, {"id": LONG_ID, "signIn": True})]

    def calls(self):
        try:
            with open(os.path.join(self.hc, "calls")) as file:
                return [json.loads(line) for line in file]
        except FileNotFoundError:
            return []

    def arguments(self):
        return [call["argv"] for call in self.calls()]

    def run_labelled(self, *extra):
        options = self.options()[:-1] + [*extra, LONG_ID]
        agent_terminal.main(options, self.keys, self.keys, self.said.append, lambda seconds: None)

    def options(self):
        return [
            "--service", "https://agents.test:%d" % self.service.port,
            "--address", "127.0.0.1:%d" % self.service.port,
            "--ca", self.internal.ca,
            "--issuer", "https://localhost:%d/realms/platform" % self.issuer.port,
            "--client-id", "agent-terminal",
            "sbx-1",
        ]

    def run_command(self, keys):
        agent_terminal.main(self.options(), keys, keys, self.said.append, lambda seconds: None)

    def test_signs_the_person_in_shows_the_mark_and_opens_the_terminal(self):
        before = termios.tcgetattr(self.keys)

        self.run_command(self.keys)

        said = "\n".join(self.said)
        self.assertIn("WXYZ", said)
        self.assertLess(said.index("has the mark for sign-in"), said.index("The terminal ended."))
        self.assertNotIn(TOKEN, said)
        self.assertEqual(SANDBOX + "/terminal", self.service.requests[-1][1].split("?")[0])
        self.assertEqual(before, termios.tcgetattr(self.keys))

    def test_shows_the_end_warning_of_the_sandbox_before_it_opens_the_terminal(self):
        ending = "ends at 2026-12-30T07:00:00Z with no work; the owner opening its terminal is work"
        self.service.answers[SANDBOX] = [(200, {"id": "sbx-1", "signIn": True, "endWarning": ending})]

        self.run_command(self.keys)

        self.assertEqual(1, self.said.count("The agent sandbox sbx-1 %s." % ending))
        self.assertEqual(SANDBOX + "/terminal", self.service.requests[-1][1].split("?")[0])

    def test_says_why_the_end_warning_cannot_be_read_and_opens_the_terminal(self):
        self.service.answers[SANDBOX] = [
            (200, {"id": "sbx-1", "signIn": True}),
            (503, {"code": "SERVICE_UNAVAILABLE"}),
        ]

        self.run_command(self.keys)

        self.assertIn(
            "The end warning of the agent sandbox sbx-1 could not be read: The service answered 503 "
            "SERVICE_UNAVAILABLE for the agent sandbox sbx-1. Read the log of agent-runtime, then run the command again.",
            self.said,
        )
        self.assertEqual(SANDBOX + "/terminal", self.service.requests[-1][1].split("?")[0])

    def test_opens_no_terminal_when_the_mark_is_gone_before_the_opening(self):
        self.service.answers[SANDBOX] = [
            (200, {"id": "sbx-1", "signIn": True}),
            (200, {"id": "sbx-1", "signIn": False}),
        ]

        with self.assertRaises(SystemExit) as stopped:
            self.run_command(self.keys)

        self.assertIn("no mark for sign-in", str(stopped.exception))
        self.assertEqual([SANDBOX, SANDBOX], [request[1] for request in self.service.requests])

    def test_opens_no_terminal_for_a_sandbox_with_no_mark_and_says_why(self):
        self.service.answers[SANDBOX] = [(200, {"id": "sbx-1", "signIn": False})]

        with self.assertRaises(SystemExit) as stopped:
            self.run_command(self.keys)

        self.assertIn("no mark for sign-in", str(stopped.exception))
        self.assertEqual([SANDBOX], [request[1] for request in self.service.requests])

    def test_sends_nothing_when_it_does_not_run_in_a_terminal(self):
        reading, writing = os.pipe()
        self.addCleanup(os.close, reading)
        self.addCleanup(os.close, writing)

        with self.assertRaises(SystemExit) as stopped:
            self.run_command(reading)

        self.assertIn("in a terminal", str(stopped.exception))
        self.assertEqual([], self.issuer.requests + self.service.requests)

    def test_has_no_default_for_the_issuer_and_the_client_and_no_option_that_skips_a_check(self):
        parser = agent_terminal.parser()
        names = {name for action in parser._actions for name in action.option_strings}

        self.assertEqual(
            {"-h", "--help", "--service", "--address", "--ca", "--issuer", "--client-id", "--label"}, names
        )
        required = {action.dest for action in parser._actions if action.required}
        self.assertEqual({"service", "ca", "issuer", "client_id", "sandbox"}, required)

    def test_names_the_sandbox_in_hc_and_removes_the_label_at_the_end(self):
        self.inside_hc()

        self.run_labelled("--label", "")

        self.assertEqual([GET, label("sandbox 0f8a1c2e"), label("")], self.arguments())

    def test_adds_the_label_and_puts_back_the_value_that_was_there(self):
        self.inside_hc()
        self.plan(labels={"where": "desk; echo $HOME"})

        self.run_labelled("--label", "ticket 412")

        self.assertEqual(
            [GET, label("sandbox 0f8a1c2e ticket 412"), label("desk; echo $HOME")], self.arguments()
        )

    def test_gives_hc_no_token(self):
        self.inside_hc()

        self.run_labelled("--label", "")

        self.assertEqual(3, len(self.calls()))
        self.assertNotIn(TOKEN, json.dumps(self.calls()))

    def test_does_not_call_hc_outside_hc(self):
        self.run_command(self.keys)

        self.assertEqual([], self.calls())

    def test_does_not_call_hc_with_label_but_no_hc_terminal_id(self):
        try:
            self.run_labelled("--label", "work")
        except SystemExit:
            pass

        self.assertEqual([], self.calls())

    def test_does_not_call_hc_without_label_even_inside_hc(self):
        self.inside_hc()

        self.run_command(self.keys)

        self.assertEqual([], self.calls())

    def test_puts_the_value_back_after_a_refusal(self):
        self.inside_hc()
        self.plan(labels={"where": "desk"})
        self.service.answers["/api/v1/agent-sandboxes/" + LONG_ID] = [(200, {"id": LONG_ID, "signIn": False})]

        with self.assertRaises(SystemExit) as stopped:
            self.run_labelled("--label", "")

        self.assertIn("no mark for sign-in", str(stopped.exception))
        self.assertEqual([GET, label("sandbox 0f8a1c2e"), label("desk")], self.arguments())

    def test_puts_the_value_back_when_a_signal_stops_the_open_terminal(self):
        for number in (signal.SIGTERM, signal.SIGHUP):
            with self.subTest(number=number):
                self.inside_hc()
                self.plan(labels={"where": "desk"})
                open(os.path.join(self.hc, "calls"), "w").close()
                play_device_flow(self.issuer, TOKEN)

                def stops(connection, reader, number=number):
                    os.write(self.person, b"x")
                    frame(reader)
                    os.kill(os.getpid(), number)
                    frame(reader)

                self.service.terminals = [stops]

                with self.assertRaises(SystemExit) as stopped:
                    self.run_labelled("--label", "")

                self.assertEqual(
                    "The command was stopped. The agent sandbox keeps the terminal.", stopped.exception.code
                )
                self.assertEqual([GET, label("sandbox 0f8a1c2e"), label("desk")], self.arguments())
                self.assertEqual(signal.SIG_DFL, signal.getsignal(number))

    def test_puts_the_value_back_and_keeps_the_exit_code_when_stopped_during_the_sign_in(self):
        script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent_terminal.py")
        for number, code in ((signal.SIGINT, 1), (signal.SIGTERM, -signal.SIGTERM), (signal.SIGHUP, -signal.SIGHUP)):
            with self.subTest(number=number):
                self.inside_hc()
                self.plan(labels={"where": "desk"})
                open(os.path.join(self.hc, "calls"), "w").close()
                command = subprocess.Popen(
                    [sys.executable, "-B", script, *self.options()[:-1], "--label", "", LONG_ID],
                    stdin=self.keys,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.PIPE,
                    text=True,
                )
                with command:
                    self.addCleanup(command.kill)
                    self.assertIn("enter the code WXYZ", command.stderr.readline())
                    command.send_signal(number)
                    command.communicate(timeout=20)

                self.assertEqual(code, command.returncode)
                self.assertEqual([GET, label("sandbox 0f8a1c2e"), label("desk")], self.arguments())

    def test_says_one_line_with_error_and_opens_the_terminal_when_hc_is_missing(self):
        self.inside_hc()
        os.remove(os.path.join(self.hc, "hc"))

        self.run_labelled("--label", "")

        messages = [msg for msg in self.said if msg.startswith("hc ")]
        self.assertEqual(1, len(messages))
        self.assertIn("hc did not set the label of this terminal:", messages[0])
        self.assertIn('Check that "hc get term-7" works', messages[0])
        self.assertIn("run this command again with --label", messages[0])
        self.assertEqual("/api/v1/agent-sandboxes/%s/terminal" % LONG_ID, self.service.requests[-1][1].split("?")[0])

    def test_says_one_line_with_error_and_opens_the_terminal_when_hc_fails_or_does_not_answer(self):
        cases = (
            ({"get": "fail"}, None, [GET]),
            ({"get": "hang"}, None, [GET]),
            ({}, "not JSON", [GET]),
            ({"label": "fail"}, None, [GET, label("sandbox 0f8a1c2e"), label("")]),
            ({"label": "hang"}, None, [GET, label("sandbox 0f8a1c2e"), label("")]),
        )
        for how, answer, calls in cases:
            with self.subTest(how=how, answer=answer):
                self.inside_hc()
                self.plan(answer=answer, **how)
                open(os.path.join(self.hc, "calls"), "w").close()
                play_device_flow(self.issuer, TOKEN)
                self.service.terminals = [ends]
                self.said.clear()

                self.run_labelled("--label", "")

                messages = [said for said in self.said if said.startswith("hc ")]
                self.assertEqual(1, len(messages))
                self.assertIn("hc did not set the label of this terminal:", messages[0])
                self.assertIn('Check that "hc get term-7" works', messages[0])
                self.assertIn("run this command again with --label", messages[0])
                self.assertEqual(calls, self.arguments())
                self.assertIn("The terminal ended.", self.said[-1])

    def test_says_one_line_with_error_when_hc_cannot_put_the_value_back(self):
        self.inside_hc()
        self.plan(labels={"where": "desk"})

        def breaks(connection, reader):
            self.plan(label="fail")
            ends(connection, reader)

        self.service.terminals = [breaks]

        self.run_labelled("--label", "")

        messages = [said for said in self.said if said.startswith("hc ")]
        self.assertEqual(1, len(messages))
        self.assertIn("hc did not put back the label of this terminal:", messages[0])
        self.assertIn("Run: hc label term-7", messages[0])
        self.assertIn("where=desk", messages[0])


if __name__ == "__main__":
    unittest.main()
