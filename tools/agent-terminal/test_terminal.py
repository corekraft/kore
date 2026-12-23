import fcntl
import os
import signal
import struct
import sys
import tempfile
import termios
import time
import unittest

import access
import terminal
from fakes import Authority, Fake, frame

TOKEN = "-".join(("made", "up", "access"))
SANDBOX = "/api/v1/agent-sandboxes/sbx-1"

watched = None


def watch(event, arguments):
    if watched is None:
        return
    if event == "subprocess.Popen" or event.startswith("os.exec") or event == "os.system":
        watched.append(event)
    if event == "open" and isinstance(arguments[1], str) and set(arguments[1]) & set("wax+"):
        watched.append("write " + str(arguments[0]))


sys.addaudithook(watch)


class Clock:
    now = 0.0

    def __call__(self):
        return self.now


def ends(connection, reader):
    connection.send(terminal.ws.CLOSE)
    frame(reader)


def cut(connection, reader):
    pass


class TerminalTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.authority = Authority(cls.directory.name, "internal-ca")
        cls.context = cls.authority.server_context("agents.test")

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    def setUp(self):
        self.service = Fake(self.context)
        self.addCleanup(self.service.close)
        self.person, self.keys = os.openpty()
        fcntl.ioctl(self.keys, termios.TIOCSWINSZ, struct.pack("HHHH", 31, 101, 0, 0))
        self.screen_end, self.screen = os.pipe()
        for descriptor in (self.person, self.keys, self.screen_end, self.screen):
            self.addCleanup(os.close, descriptor)
        self.before = termios.tcgetattr(self.keys)
        self.clock = Clock()
        self.said = []
        self.presses = []
        self.requests_at_each_question = []
        url = "https://agents.test:%d" % self.service.port
        self.client = access.service(url, self.authority.ca, "127.0.0.1:%d" % self.service.port)

    def say(self, message):
        self.said.append(message)
        if terminal.ASK in message:
            self.requests_at_each_question.append(len(self.service.requests))
            os.write(self.person, self.presses.pop(0) if self.presses else b"\x04")

    def open(self):
        terminal.session(self.client, "sbx-1", TOKEN, self.keys, self.screen, self.say, self.clock)

    def shown(self):
        os.set_blocking(self.screen_end, False)
        try:
            return os.read(self.screen_end, 65536)
        except BlockingIOError:
            return b""

    def assert_normal_again(self):
        self.assertEqual(self.before, termios.tcgetattr(self.keys))

    def test_shows_the_output_sends_the_keys_and_the_window_size_and_ends_with_the_terminal(self):
        typed = []

        def relay(connection, reader):
            os.write(self.person, b"hello\r")
            typed.append(frame(reader))
            connection.send(terminal.ws.BINARY, b"welcome")
            ends(connection, reader)

        self.service.terminals = [relay]

        self.open()

        self.assertEqual([(terminal.ws.BINARY, b"hello\r")], typed)
        self.assertEqual(b"welcome", self.shown())
        path, headers = self.service.requests[0][1:3]
        self.assertEqual(SANDBOX + "/terminal?name=main&rows=31&cols=101", path)
        self.assertEqual("Bearer " + TOKEN, headers["Authorization"])
        self.assert_normal_again()

    def test_answers_each_ping_and_keeps_one_terminal_open_for_30_minutes(self):
        answered = []

        def relay(connection, reader):
            for number in range(60):
                self.clock.now += 30
                connection.send(terminal.ws.PING, b"%d" % number)
                answered.append(frame(reader))
                time.sleep(terminal.POLL_SECONDS / 10)
            ends(connection, reader)

        self.service.terminals = [relay]

        self.open()

        self.assertEqual([(terminal.ws.PONG, b"%d" % number) for number in range(60)], answered)
        self.assertEqual(1800, self.clock.now)
        self.assertEqual(1, len(self.service.requests))

    def test_connects_to_the_same_sandbox_again_only_after_the_person_presses_enter(self):
        def back(connection, reader):
            connection.send(terminal.ws.BINARY, b"back")
            ends(connection, reader)

        self.service.terminals = [cut, back]
        self.presses = [b"\r"]

        self.open()

        self.assertEqual([1], self.requests_at_each_question)
        self.assertEqual(2, len(self.service.requests))
        self.assertEqual(self.service.requests[0][1], self.service.requests[1][1])
        self.assertEqual(b"back", self.shown())
        self.assertEqual(["The connection was cut. " + terminal.ASK], self.said)
        self.assert_normal_again()

    def test_opens_no_terminal_again_when_the_person_presses_no_enter(self):
        self.service.terminals = [cut, ends]

        self.open()

        self.assertEqual(1, len(self.service.requests))
        self.assert_normal_again()

    def test_asks_again_when_the_service_cannot_be_reached_after_a_cut(self):
        reached = self.client.address

        def ask(message):
            if terminal.ASK in message:
                self.client.address = reached if len(self.presses) == 1 else ("127.0.0.1", 1)
            self.say(message)

        self.service.terminals = [cut, ends]
        self.presses = [b"\r", b"\r", b"\r"]

        terminal.session(self.client, "sbx-1", TOKEN, self.keys, self.screen, ask, self.clock)

        self.assertEqual([1, 1, 1], self.requests_at_each_question)
        self.assertEqual(2, len(self.service.requests))

    def test_asks_again_when_a_gateway_answers_the_reconnection(self):
        self.service.terminals = [cut]
        self.service.answers[SANDBOX + "/terminal?name=main&rows=31&cols=101"] = [(503, {"code": "MADE_UP"})]
        self.presses = [b"\r"]

        self.open()

        self.assertEqual([1, 2], self.requests_at_each_question)

    def test_asks_again_while_the_service_still_holds_the_cut_terminal_open(self):
        held = (409, {"code": "PERSON_TERMINAL_OPEN", "message": "Wait 2 minutes."})
        self.service.answers[SANDBOX + "/terminal?name=main&rows=31&cols=101"] = [held]

        def ask(message):
            if terminal.ASK in message and len(self.presses) == 1:
                self.service.terminals = [ends]
            self.say(message)

        self.service.terminals = [cut]
        self.presses = [b"\r", b"\r"]

        terminal.session(self.client, "sbx-1", TOKEN, self.keys, self.screen, ask, self.clock)

        self.assertEqual([1, 2], self.requests_at_each_question)
        self.assertEqual(3, len(self.service.requests))
        self.assertIn("409 PERSON_TERMINAL_OPEN", self.said[1])
        self.assertIn("Wait 2 minutes.", self.said[1])
        self.assert_normal_again()

    def test_a_key_typed_before_the_question_does_not_connect_again(self):
        real = self.client.open
        attempts = []

        def open_while_the_person_types():
            attempts.append(True)
            if len(attempts) == 2:
                os.write(self.person, b"\r")
                raise access.Refused("agents.test did not answer.")
            return real()

        self.client.open = open_while_the_person_types
        self.service.terminals = [cut, ends]
        self.presses = [b"\r"]

        self.open()

        self.assertEqual(2, len(attempts))
        self.assertEqual(1, len(self.service.requests))
        self.assert_normal_again()

    def test_asks_for_the_end_warning_before_each_opening_with_the_terminal_still_normal(self):
        asked = []

        def warn():
            asked.append((len(self.service.requests), termios.tcgetattr(self.keys) == self.before))

        self.service.terminals = [cut, ends]
        self.presses = [b"\r"]

        terminal.session(self.client, "sbx-1", TOKEN, self.keys, self.screen, self.say, self.clock, warn)

        self.assertEqual([(0, True), (1, True)], asked)

    def test_says_why_the_connection_was_cut(self):
        def broken(connection, reader):
            connection.send(terminal.ws.CONTINUATION, b"x")
            frame(reader)

        self.service.terminals = [broken]

        self.open()

        why = "the fragments are out of order. Send the fragments in order."
        self.assertEqual(["The connection was cut: %s %s" % (why, terminal.ASK)], self.said)

    def test_a_screen_that_takes_no_output_is_not_a_cut_connection(self):
        def shows(connection, reader):
            connection.send(terminal.ws.BINARY, b"welcome")
            frame(reader)

        self.service.terminals = [shows]
        self.screen = self.screen_end

        with self.assertRaises(OSError):
            self.open()

        self.assert_normal_again()

    def silent(self, connection, reader):
        self.clock.now += terminal.SILENT_SECONDS + 1
        frame(reader)

    def test_says_that_the_terminal_ended_and_asks_when_nothing_comes_from_the_service(self):
        self.service.terminals = [self.silent, ends]
        self.presses = [b"\r"]

        self.open()

        self.assertEqual(2, len(self.service.requests))
        self.assertEqual(
            ["The terminal ended: nothing came from the service for 90 seconds. " + terminal.ASK], self.said
        )
        self.assert_normal_again()

    def test_says_that_the_terminal_ended_before_the_service_refuses_the_next_connection(self):
        self.service.terminals = [self.silent]
        self.presses = [b"\r"]

        with self.assertRaises(access.Refused):
            self.open()

        self.assertIn("The terminal ended: nothing came from the service", " ".join(self.said))

    def test_says_to_run_it_again_when_a_reconnection_comes_after_the_token_ended(self):
        ended = {"code": "CALLER_UNKNOWN", "message": "The token is not valid."}
        self.service.terminals = [cut]
        self.service.answers[SANDBOX + "/terminal?name=main&rows=31&cols=101"] = [(401, ended)]
        self.presses = [b"\r"]

        with self.assertRaises(access.Refused) as refused:
            self.open()

        self.assertIn(
            "401 CALLER_UNKNOWN and opened no terminal. Run the command again and confirm the sign-in in the browser.",
            str(refused.exception),
        )
        self.assert_normal_again()

    def test_does_not_try_again_when_the_service_refuses_the_terminal(self):
        with self.assertRaises(access.Refused) as refused:
            self.open()

        self.assertIn("404 SANDBOX_NOT_FOUND", str(refused.exception))
        self.assertIn("Check the id and run the command again.", str(refused.exception))
        self.assertEqual(1, len(self.service.requests))
        self.assert_normal_again()

    def test_leaves_the_terminal_normal_when_the_command_is_killed(self):
        def killed(connection, reader):
            os.write(self.person, b"x")
            frame(reader)
            os.kill(os.getpid(), signal.SIGTERM)
            frame(reader)

        self.service.terminals = [killed]

        with self.assertRaises(SystemExit):
            self.open()

        self.assert_normal_again()
        self.assertEqual(signal.SIG_DFL, signal.getsignal(signal.SIGTERM))

    def test_sends_a_new_window_size_to_the_relay(self):
        sent = []

        def relay(connection, reader):
            os.write(self.person, b"x")
            frame(reader)
            fcntl.ioctl(self.keys, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 90, 0, 0))
            os.kill(os.getpid(), signal.SIGWINCH)
            sent.append(frame(reader))
            ends(connection, reader)

        self.service.terminals = [relay]

        self.open()

        self.assertEqual([(terminal.ws.TEXT, b"resize 40 90")], sent)

    def test_writes_no_file_and_starts_no_program_so_no_terminal_record_exists(self):
        global watched

        def relay(connection, reader):
            connection.send(terminal.ws.BINARY, b"a secret on the screen")
            ends(connection, reader)

        self.service.terminals = [relay]
        watched = []
        try:
            self.open()
        finally:
            seen, watched = watched, None

        self.assertEqual([], seen)
        self.assertNotIn(TOKEN, " ".join(self.said))


if __name__ == "__main__":
    unittest.main()
