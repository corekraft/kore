import os
import tempfile
import termios
import unittest
from unittest import mock

import agent_terminal
import terminal
from fakes import Authority, Fake, frame, play_device_flow

TOKEN = "-".join(("made", "up", "access"))
SANDBOX = "/api/v1/agent-sandboxes/sbx-1"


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
        person, self.keys = os.openpty()
        self.addCleanup(os.close, person)
        self.addCleanup(os.close, self.keys)
        self.said = []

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

        self.assertEqual({"-h", "--help", "--service", "--address", "--ca", "--issuer", "--client-id"}, names)
        required = {action.dest for action in parser._actions if action.required}
        self.assertEqual({"service", "ca", "issuer", "client_id", "sandbox"}, required)


if __name__ == "__main__":
    unittest.main()
