import base64
import contextlib
import io
import json
import os
import socket
import stat
import subprocess
import tempfile
import threading
import time
import unittest
from unittest import mock
import urllib.error
import urllib.parse
import urllib.request

import claude_input
import relay
import work
import ws

FAKE_HC = """#!/bin/sh
case "$1" in
  exec) while [ "$1" != -- ]; do shift; done; shift; exec "$@" ;;
  get) [ "$2" != hung ] || exec sleep 30; if [ -f "$HC_STATE/$2.finished" ]; then printf '{"name":"%s","state":"finished"}\n' "$2"; elif [ -f "$HC_STATE/$2" ]; then printf '{"name":"%s","state":"live"}\n' "$2"; else printf '{"error":{"kind":"not_found","message":"no terminal"}}\n' >&2; exit 3; fi ;;
  rm) echo "$2" >> "$HC_STATE/removed"; rm -f "$HC_STATE/$2" "$HC_STATE/$2.finished"; printf '{"removed":"%s"}\n' "$2" ;;
  stop|kill) rm -f "$HC_STATE/$2" ;;
  run) [ "$6" != broken ] || { echo "no hc server" >&2; exit 1; }; echo "$*" >> "$HC_STATE/runs"; touch "$HC_STATE/$6" ;;
  attach) echo $$ > "$HC_STATE/attached"; [ "$2" != stubborn ] || trap "" HUP; stty size; stty -echo; read line; echo "got:$line in $2"; read line; stty size ;;
esac
"""


def connect(url):
    parts = urllib.parse.urlsplit(url)
    stream = socket.create_connection((parts.hostname, parts.port), timeout=5)
    key = base64.b64encode(os.urandom(16)).decode()
    request = "GET %s?%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
    request += "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: %s\r\n\r\n"
    stream.sendall((request % (parts.path, parts.query, parts.netloc, key)).encode())
    reader = stream.makefile("rb")
    head = list(iter(reader.readline, b"\r\n"))
    if b" 101 " not in head[0]:
        body = reader.read().decode()
        reader.close()
        stream.close()
        raise ValueError(body)
    assert any(ws.accept_key(key).encode() in line for line in head), head
    connection = ws.Connection(reader, stream.sendall, masks=True)
    connection.close = lambda: (reader.close(), stream.close())
    connection.stream = stream
    return connection


def ended(path):
    with open(path) as file:
        return not os.path.exists("/proc/" + file.read().strip())


def frame(opcode, payload, final=True):
    mask = os.urandom(4)
    return bytes([(0x80 if final else 0) | opcode, 0x80 | len(payload)]) + mask + ws.apply(mask, payload)


class RelayTest(unittest.TestCase):
    def setUp(self):
        self.state = tempfile.TemporaryDirectory()
        fake = os.path.join(self.state.name, "hc")
        with open(fake, "w") as file:
            file.write(FAKE_HC)
        os.chmod(fake, stat.S_IRWXU)
        os.environ["HC_STATE"] = self.state.name
        self.hc = fake
        self.serve()

    def serve(self):
        server = relay.server(("127.0.0.1", 0), self.hc)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.server = server
        self.base = "http://127.0.0.1:%d" % server.server_address[1]

    def tearDown(self):
        self.doCleanups()
        self.state.cleanup()

    def post(self, body):
        request = urllib.request.Request(self.base + "/commands", data=body, method="POST")
        with urllib.request.urlopen(request) as answer:
            return json.load(answer)

    def read_until(self, connection, text):
        seen = b""
        while text not in seen:
            opcode, payload = connection.receive()
            self.assertNotEqual(opcode, ws.CLOSE, seen)
            seen += payload
        return seen

    def limit(self, **limits):
        for name, value in limits.items():
            patch = mock.patch.object(relay, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def assert_dropped_while_it_sends(self, stream, byte):
        deadline = time.monotonic() + 5
        stream.settimeout(0.1)
        while time.monotonic() < deadline:
            try:
                stream.send(byte)
                if not stream.recv(1):
                    return
            except TimeoutError:
                pass
            except OSError:
                return
        self.fail("the relay still reads from a slow client")

    def above_the_limit(self):
        self.limit(CONNECTIONS=1)
        self.serve()
        holder = socket.create_connection(self.server.server_address, timeout=5)
        self.addCleanup(holder.close)
        caller = socket.create_connection(self.server.server_address, timeout=5)
        self.addCleanup(caller.close)
        return caller

    def assert_the_whole_refusal(self, stream):
        with stream.makefile("rb") as reader:
            head, _, body = reader.read().partition(b"\r\n\r\n")
        self.assertIn(b" 503 ", head)
        self.assertIn(b"Content-Length: %d\r\n" % len(body), head)
        self.assertEqual("The relay serves 1 connections at one time. Close one, then try again.", json.loads(body)["error"])

    def assert_cut_off_while_it_sends(self, stream, data, pause):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            try:
                stream.sendall(data)
            except TimeoutError:
                break
            except OSError:
                return
            time.sleep(pause)
        self.fail("the relay still reads from a refused caller")

    def command(self, command):
        return self.post(json.dumps({"command": command}).encode())

    def open_terminal(self, name="proof"):
        connection = connect(self.base + "/terminal?name=" + name)
        self.addCleanup(connection.close)
        self.read_until(connection, b"\n")
        return connection

    def assert_attach_ends(self):
        path = os.path.join(self.state.name, "attached")
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and not (os.path.exists(path) and ended(path)):
            time.sleep(0.05)
        self.assertTrue(os.path.exists(path) and ended(path), "hc attach still runs")

    def assert_closed(self, connection):
        while (closing := connection.receive())[0] != ws.CLOSE:
            pass
        return closing[1]

    def test_returns_the_output_and_the_exit_code_of_a_command(self):
        answer = self.post(json.dumps({"command": "echo out; echo err >&2; exit 3"}).encode())
        self.assertEqual({"stdout": "out\n", "stderr": "err\n", "exitCode": 3}, answer)

    def test_hands_a_command_to_the_hc_server_and_runs_nothing_itself(self):
        marker = os.path.join(self.state.name, "ran")
        self.server.RequestHandlerClass.hc = "/bin/echo"
        answer = self.post(json.dumps({"command": "touch " + marker}).encode())
        self.assertEqual("exec --timeout 600 -- sh -c touch %s\n" % marker, answer["stdout"])
        self.assertFalse(os.path.exists(marker))

    def test_refuses_a_body_with_no_command_and_says_what_to_send(self):
        with self.assertRaises(urllib.error.HTTPError) as refused:
            self.post(b"{}")
        self.assertEqual(400, refused.exception.code)
        self.assertIn('Send {"command"', json.load(refused.exception)["error"])
        refused.exception.close()

    def test_refuses_a_body_length_that_is_not_in_the_limit_and_reads_nothing(self):
        for length in ("-1", "65537", "many"):
            parts = urllib.parse.urlsplit(self.base)
            with socket.create_connection((parts.hostname, parts.port), timeout=10) as stream:
                stream.sendall(("POST /commands HTTP/1.1\r\nHost: x\r\nContent-Length: %s\r\n\r\n" % length).encode())
                self.assertIn(b" 413 ", stream.makefile("rb").readline(), length)

    def test_passes_typed_lines_and_the_window_size_to_the_named_terminal(self):
        connection = connect(self.base + "/terminal?name=proof&rows=31&cols=101")
        self.read_until(connection, b"31 101")
        connection.send(ws.BINARY, b"hello\n")
        self.read_until(connection, b"got:hello in proof")
        connection.send(ws.TEXT, b"resize 40 90")
        connection.send(ws.BINARY, b"\n")
        self.read_until(connection, b"40 90")
        while connection.receive()[0] != ws.CLOSE:
            pass
        connection.close()

    def test_starts_a_shell_only_when_the_terminal_does_not_exist(self):
        for _ in range(2):
            connection = connect(self.base + "/terminal?name=proof")
            self.read_until(connection, b"\n")
            connection.close()
        with open(os.path.join(self.state.name, "runs")) as file:
            self.assertEqual(1, len(file.readlines()))

    def test_starts_terminal_main_in_the_work_folder_and_each_other_one_where_it_is(self):
        with mock.patch.dict(os.environ, {"HOME": self.state.name}):
            for name in ("main", "proof"):
                connection = connect(self.base + "/terminal?name=" + name)
                self.read_until(connection, b"\n")
                connection.close()
        with open(os.path.join(self.state.name, "runs")) as file:
            main, other = file.read().splitlines()
        folder = os.path.join(os.path.realpath(self.state.name), "work")
        self.assertIn("--name main --cwd %s -- bash" % folder, main)
        self.assertTrue(os.path.isdir(folder))
        self.assertNotIn("--cwd", other)

    def test_opens_no_terminal_main_when_it_cannot_make_the_work_folder(self):
        with mock.patch.dict(os.environ, {"HOME": self.hc}), self.assertRaises(ValueError) as refused:
            connect(self.base + "/terminal?name=main")
        self.assertIn("~/work is not a folder", str(refused.exception))
        self.assertIn("Remove the file in its place, then call again", str(refused.exception))
        self.assertNotIn("hc did not start a shell", str(refused.exception))
        self.assertFalse(os.path.exists(os.path.join(self.state.name, "runs")))

    def test_refuses_a_terminal_that_it_cannot_open_and_says_why(self):
        for name, why in (("--help", "Send a name"), ("broken", "no hc server")):
            with self.assertRaises(ValueError) as refused:
                connect(self.base + "/terminal?name=" + name)
            self.assertIn(why, str(refused.exception))

    def test_ends_the_attach_when_output_cannot_be_sent_and_keeps_the_shell(self):
        with mock.patch.object(ws.Connection, "send", side_effect=OSError):
            connection = connect(self.base + "/terminal?name=proof")
            self.assert_attach_ends()
            connection.close()
        self.assertTrue(os.path.exists(os.path.join(self.state.name, "proof")))

    def test_ends_the_connection_and_the_attach_on_a_broken_frame_and_types_nothing(self):
        whole = frame(ws.BINARY, b"rm -rf x\n")
        cuts = (whole[:1], bytes([0x82, 0xFE, 0]), bytes([0x82, 0x85, 1]), whole[:-1])
        started = frame(ws.BINARY, b"x", final=False)
        too_long = started + bytes([0x80, 0xFF]) + ws.MAX_FRAME.to_bytes(8, "big")
        controls = (frame(ws.PING, b"x", final=False), bytes([0x89, 0xFE, 0, 126]) + bytes(130))
        for broken in cuts + controls + (too_long, frame(0, b"x"), started + frame(ws.BINARY, b"y")):
            with self.subTest(broken=broken), mock.patch.object(relay.os, "write", wraps=os.write) as write:
                connection = self.open_terminal()
                connection.stream.sendall(broken)
                if broken in cuts:
                    connection.stream.shutdown(socket.SHUT_WR)
                self.assertIn(b"smaller messages" if broken == too_long else b"Send", self.assert_closed(connection))
                self.assert_attach_ends()
                write.assert_not_called()

    def test_joins_the_fragments_of_a_message_and_answers_a_ping_between_them(self):
        connection = self.open_terminal()
        connection.stream.sendall(frame(ws.BINARY, b"hel", final=False) + frame(ws.PING, b"now"))
        connection.stream.sendall(frame(0, b"l", final=False) + frame(0, b"o\n"))
        self.read_until(connection, b"got:hello in proof")

    def test_types_the_whole_payload_when_the_terminal_takes_part_of_it(self):
        write = os.write
        with mock.patch.object(relay.os, "write", lambda terminal, data: write(terminal, bytes(data[:2]))):
            connection = self.open_terminal()
            connection.send(ws.BINARY, b"hello\n")
            self.read_until(connection, b"got:hello in proof")

    def test_disconnects_a_silent_client_and_ends_an_attach_that_ignores_the_hangup(self):
        self.limit(READ_SECONDS=0.5, STOP_SECONDS=0.5)
        for name in ("proof", "stubborn"):
            with self.subTest(name=name):
                connection = self.open_terminal(name)
                self.assertIn(b"answer the pings", self.assert_closed(connection))
                self.assert_attach_ends()

    def test_keeps_a_terminal_client_that_answers_the_pings(self):
        self.limit(READ_SECONDS=1, PING_SECONDS=0.2)
        connection = self.open_terminal()
        typing = threading.Timer(2, connection.send, (ws.BINARY, b"hello\n"))
        typing.start()
        self.addCleanup(typing.join)
        self.read_until(connection, b"got:hello in proof")

    def test_disconnects_a_client_that_sends_its_frame_too_slowly(self):
        self.limit(READ_SECONDS=0.5)
        connection = self.open_terminal()
        connection.stream.sendall(bytes([0x82, 0xFE, 0x10]))
        self.assert_dropped_while_it_sends(connection.stream, b"x")
        self.assert_attach_ends()

    def test_disconnects_a_client_that_sends_its_request_too_slowly(self):
        self.limit(READ_SECONDS=0.5)
        head = b"POST /commands HTTP/1.1\r\nHost: x\r\n"
        parts = urllib.parse.urlsplit(self.base)
        for start in (b"", head, head + b"Content-Length: 100\r\n\r\n{"):
            with self.subTest(start=start), socket.create_connection((parts.hostname, parts.port)) as stream:
                stream.sendall(start)
                self.assert_dropped_while_it_sends(stream, b"x")

    def test_refuses_a_connection_above_the_limit_and_takes_the_next_one_after(self):
        self.limit(CONNECTIONS=1)
        self.serve()
        connection = self.open_terminal()
        with self.assertRaises(urllib.error.HTTPError) as refused:
            self.command("true")
        self.assertEqual(503, refused.exception.code)
        self.assertIn("1 connections", json.load(refused.exception)["error"])
        refused.exception.close()
        connection.close()
        deadline = time.monotonic() + 5
        while True:
            try:
                self.assertEqual(0, self.command("true")["exitCode"])
                break
            except (OSError, urllib.error.HTTPError) as busy:
                self.assertLess(time.monotonic(), deadline, busy)
                time.sleep(0.05)

    def test_gives_the_whole_refusal_to_a_caller_that_sends_its_body_after_a_pause(self):
        caller = self.above_the_limit()
        caller.sendall(b"POST /commands HTTP/1.1\r\nHost: x\r\nContent-Length: 19\r\n\r\n")
        time.sleep(0.3)
        caller.sendall(b'{"command":')
        time.sleep(0.3)
        caller.sendall(b' "true"}')
        self.assert_the_whole_refusal(caller)

    def test_gives_the_whole_refusal_to_a_caller_that_sends_the_largest_work(self):
        caller = self.above_the_limit()
        head = b"PUT /work/1 HTTP/1.1\r\nHost: x\r\nContent-Length: %d\r\n\r\n" % relay.WORK_LIMIT
        caller.sendall(head + bytes(relay.WORK_LIMIT))
        self.assert_the_whole_refusal(caller)

    def test_refuses_a_close_of_a_run_that_is_not_open_with_404_and_the_next_step(self):
        request = urllib.request.Request(self.base + "/work/8519/close", data=b"", method="POST")
        with self.assertRaises(urllib.request.HTTPError) as refused:
            urllib.request.urlopen(request)
        self.assertEqual(404, refused.exception.code)
        self.assertIn("holds no open run of number 8519", refused.exception.read().decode())

    def test_answers_the_next_caller_while_a_refused_one_sends_nothing(self):
        self.limit(DRAIN_SECONDS=30)
        self.above_the_limit()
        with socket.create_connection(self.server.server_address, timeout=5) as following:
            self.assert_the_whole_refusal(following)

    def test_stops_reading_a_refused_caller_after_a_short_time(self):
        self.limit(DRAIN_SECONDS=0.5)
        self.assert_cut_off_while_it_sends(self.above_the_limit(), b"x", 0.05)

    def test_stops_reading_a_refused_caller_after_a_limit_of_bytes(self):
        self.limit(DRAIN_SECONDS=30, DRAIN_LIMIT=1000)
        self.assert_cut_off_while_it_sends(self.above_the_limit(), bytes(65536), 0)

    def test_waits_for_no_more_refused_clients_than_it_serves_connections(self):
        self.limit(DRAIN_SECONDS=30)
        self.above_the_limit()
        with socket.create_connection(self.server.server_address, timeout=5) as following:
            self.assert_cut_off_while_it_sends(following, b"x", 0.05)

    def test_gives_the_503_answer_to_a_caller_above_the_limit_that_sends_nothing(self):
        caller = self.above_the_limit()
        self.assert_the_whole_refusal(caller)

    def test_drains_the_next_refused_caller_after_a_refusal_ends_and_gives_it_the_whole_refusal(self):
        self.limit(DRAIN_SECONDS=0.5)
        self.assert_the_whole_refusal(self.above_the_limit())
        deadline = time.monotonic() + 5
        while True:
            caller = socket.create_connection(self.server.server_address, timeout=5)
            try:
                caller.sendall(b"POST /commands HTTP/1.1\r\nHost: x\r\nContent-Length: 19\r\n\r\n")
                time.sleep(0.1)
                caller.sendall(b'{"command":')
                time.sleep(0.1)
                caller.sendall(b' "true"}')
                self.assert_the_whole_refusal(caller)
                return
            except (OSError, AssertionError):
                if time.monotonic() > deadline:
                    raise
                time.sleep(0.05)
            finally:
                caller.close()

    def test_cuts_the_output_above_the_limit_and_marks_the_cut(self):
        self.limit(OUTPUT_LIMIT=1000)
        answer = self.command("head -c 3000000 /dev/zero | tr '\\0' a; printf short >&2")
        self.assertEqual("a" * 1000 + "\n[relay: the output is cut at 1000 bytes. Write it to a file and read it in parts.]\n", answer["stdout"])
        self.assertEqual("short", answer["stderr"])
        self.assertEqual(0, answer["exitCode"])

    def test_ends_a_command_that_does_not_end_in_time_and_says_so(self):
        for command in ("echo so far; exec sleep 30", "exec >&- 2>&-; exec sleep 30", "while :; do echo y; sleep 0.01; done"):
            with self.subTest(command=command):
                self.limit(COMMAND_DEADLINE=0.5)
                answer = self.command(command)
                self.assertNotEqual(0, answer["exitCode"])
                self.assertIn("[relay: the command did not end in 0.5 seconds. Run it in a terminal.]", answer["stderr"])

    def test_refuses_a_terminal_when_hc_does_not_answer_in_time(self):
        self.limit(HC_SECONDS=0.5)
        with self.assertRaises(ValueError) as refused:
            connect(self.base + "/terminal?name=hung")
        self.assertIn("no answer in 0.5 seconds", str(refused.exception))

    def test_an_uncaught_error_after_a_command_prints_none_of_its_output(self):
        printed = io.StringIO()
        failure = OSError("the answer could not be written")
        with mock.patch.object(relay.json, "dumps", side_effect=failure), contextlib.redirect_stderr(printed):
            with self.assertRaises(OSError):
                self.post(b'{"command": "echo made-up-value"}')
            deadline = time.monotonic() + 5
            while "could not be written" not in printed.getvalue() and time.monotonic() < deadline:
                time.sleep(0.05)
        self.assertIn("the answer could not be written", printed.getvalue())
        self.assertNotIn("made-up-value", printed.getvalue())

    def test_refuses_terminal_main_with_the_cause_and_starts_no_shell_when_the_work_folder_is_blocked(self):
        blocked = os.path.join(self.state.name, "not-a-folder")
        open(blocked, "w").close()
        with mock.patch.dict(os.environ, {"HOME": blocked}), self.assertRaises(ValueError) as refused:
            connect(self.base + "/terminal?name=main")
        self.assertIn("Not a directory", str(refused.exception))
        self.assertIn("Remove the file in its place", str(refused.exception))
        self.assertNotIn("hc did not start a shell", str(refused.exception))
        self.assertFalse(os.path.exists(os.path.join(self.state.name, "runs")))

    def test_gives_a_new_shell_when_the_terminal_finished_and_attaches_to_it(self):
        first = connect(self.base + "/terminal?name=proof")
        self.read_until(first, b"\n")
        first.close()
        open(os.path.join(self.state.name, "proof.finished"), "w").close()
        connection = self.open_terminal()
        connection.send(ws.BINARY, b"hello\n")
        self.read_until(connection, b"got:hello in proof")
        line = "run --bg --no-parent --no-notify --name proof -- bash"
        with open(os.path.join(self.state.name, "runs")) as file:
            self.assertEqual([line, line], file.read().splitlines())
        with open(os.path.join(self.state.name, "removed")) as file:
            self.assertEqual(["proof"], file.read().splitlines())

    def test_attaches_to_a_live_terminal_without_removing_or_starting_it_again(self):
        self.open_terminal()
        self.open_terminal()
        with open(os.path.join(self.state.name, "runs")) as file:
            self.assertEqual(1, len(file.read().splitlines()))
        self.assertFalse(os.path.exists(os.path.join(self.state.name, "removed")))


def hc_get(name, state):
    return subprocess.CompletedProcess([], 0, stdout=json.dumps({"name": name, "state": state}).encode(), stderr=b"")


def hc_missing(name):
    text = json.dumps({"error": {"kind": "not_found", "message": 'no terminal "%s"' % name}})
    return subprocess.CompletedProcess([], 3, stdout=b"", stderr=text.encode())


def hc_answer(code=0, stderr=b""):
    return subprocess.CompletedProcess([], code, stdout=b"", stderr=stderr)


class StartTest(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.home = home.name
        patch = mock.patch.dict(os.environ, {"HOME": self.home})
        patch.start()
        self.addCleanup(patch.stop)

    def ensure(self, name, *answers):
        with mock.patch.object(relay.subprocess, "run", side_effect=list(answers)) as run:
            failure = relay.Relay.__new__(relay.Relay).ensure(name)
        return failure, [call.args[0] for call in run.call_args_list]

    def start(self, name):
        return self.ensure(name, hc_missing(name), hc_answer())

    def test_starts_terminal_main_in_the_work_folder_and_each_other_one_where_it_is(self):
        folder = os.path.join(os.path.realpath(self.home), "work")
        failure, main = self.start("main")
        _, other = self.start("proof")
        self.assertIsNone(failure)
        self.assertEqual(
            ["hc", "run", "--bg", "--no-parent", "--no-notify", "--name", "main", "--cwd", folder, "--", "bash"],
            main[1],
        )
        self.assertEqual(["hc", "run", "--bg", "--no-parent", "--no-notify", "--name", "proof", "--", "bash"], other[1])
        self.assertTrue(os.path.isdir(folder))

    def test_opens_no_terminal_main_when_it_cannot_make_the_work_folder_and_says_how_to_fix_it(self):
        blocked = os.path.join(self.home, "not-a-folder")
        open(blocked, "w").close()
        with mock.patch.dict(os.environ, {"HOME": blocked}), mock.patch.object(relay.subprocess, "run", side_effect=[hc_missing("main")]) as run:
            with self.assertRaises(relay.WorkFolderError) as refused:
                relay.Relay.__new__(relay.Relay).ensure("main")
        self.assertIn("Not a directory", str(refused.exception))
        self.assertIn("Remove the file in its place", str(refused.exception))
        self.assertEqual(1, run.call_count)

    def test_says_to_check_the_permissions_when_the_work_folder_is_denied(self):
        denied = mock.patch.object(relay.os, "makedirs", side_effect=PermissionError("denied"))
        with denied, mock.patch.object(relay.subprocess, "run", side_effect=[hc_missing("main")]) as run:
            with self.assertRaises(relay.WorkFolderError) as refused:
                relay.Relay.__new__(relay.Relay).ensure("main")
        self.assertIn("Check its permissions", str(refused.exception))
        self.assertEqual(1, run.call_count)

    def test_keeps_a_live_terminal_attached_and_starts_no_shell(self):
        failure, calls = self.ensure("main", hc_get("main", "live"))
        self.assertIsNone(failure)
        self.assertEqual([["hc", "get", "main", "--json"]], calls)

    def test_removes_a_finished_terminal_and_starts_a_new_shell_in_the_work_folder(self):
        folder = os.path.join(os.path.realpath(self.home), "work")
        failure, calls = self.ensure("main", hc_get("main", "finished"), hc_answer(), hc_answer())
        self.assertIsNone(failure)
        self.assertEqual(
            [
                ["hc", "get", "main", "--json"],
                ["hc", "rm", "main"],
                ["hc", "run", "--bg", "--no-parent", "--no-notify", "--name", "main", "--cwd", folder, "--", "bash"],
            ],
            calls,
        )
        self.assertTrue(os.path.isdir(folder))

    def test_removes_a_finished_terminal_of_another_name_and_starts_it_where_it_was(self):
        failure, calls = self.ensure("proof", hc_get("proof", "finished"), hc_answer(), hc_answer())
        self.assertIsNone(failure)
        self.assertEqual(
            [
                ["hc", "get", "proof", "--json"],
                ["hc", "rm", "proof"],
                ["hc", "run", "--bg", "--no-parent", "--no-notify", "--name", "proof", "--", "bash"],
            ],
            calls,
        )

    def test_refuses_a_finished_terminal_that_cannot_be_removed_and_starts_no_shell(self):
        failure, calls = self.ensure("main", hc_get("main", "finished"), hc_answer(1, b'{"error":{"message":"busy"}}'))
        self.assertEqual(
            'the finished terminal main cannot be removed: {"error":{"message":"busy"}}. Run hc rm main in the actor, then call again.',
            failure,
        )
        self.assertEqual([["hc", "get", "main", "--json"], ["hc", "rm", "main"]], calls)

    def refusal(self, answer):
        with mock.patch.object(relay.subprocess, "run", side_effect=[answer]) as run:
            with self.assertRaises(relay.UnreadableState) as refused:
                relay.Relay.__new__(relay.Relay).ensure("main")
        self.assertEqual([["hc", "get", "main", "--json"]], [call.args[0] for call in run.call_args_list])
        return str(refused.exception)

    def test_says_that_hc_get_failed_and_the_next_step_when_hc_exits_with_an_error(self):
        answer = subprocess.CompletedProcess([], 1, stdout=b"", stderr=b'{"error":{"kind":"io","message":"x"}}')
        self.assertEqual(
            "hc get main --json failed. Run hc get main --json in the actor, fix what it reports, then call again.",
            self.refusal(answer),
        )

    def test_says_that_the_answer_is_not_json_and_the_next_step_when_hc_get_prints_no_object(self):
        self.assertEqual(
            "hc get main --json did not print a JSON object. Run hc get main --json in the actor and check its output, then call again.",
            self.refusal(subprocess.CompletedProcess([], 0, stdout=b"not json", stderr=b"")),
        )

    def test_says_that_the_state_is_unknown_and_the_next_step_when_hc_get_prints_a_state_it_does_not_know(self):
        self.assertEqual(
            "hc get main --json printed a state that the relay does not know. The relay knows live and finished. Run hc get main --json in the actor, fix the terminal, then call again.",
            self.refusal(hc_get("main", "paused")),
        )

    def test_checks_the_work_folder_before_it_removes_a_finished_terminal_main(self):
        blocked = os.path.join(self.home, "not-a-folder")
        open(blocked, "w").close()
        with mock.patch.dict(os.environ, {"HOME": blocked}), mock.patch.object(relay.subprocess, "run", side_effect=[hc_get("main", "finished")]) as run:
            with self.assertRaises(relay.WorkFolderError) as refused:
                relay.Relay.__new__(relay.Relay).ensure("main")
        self.assertIn("Remove the file in its place, then call again", str(refused.exception))
        self.assertEqual(1, run.call_count)


class Refusing:
    cause = None

    def start(self, number, ticket, archive):
        raise self.cause


class RefusedStartTest(unittest.TestCase):
    def setUp(self):
        self.refusing = Refusing()
        server = relay.server(("127.0.0.1", 0), "hc", self.refusing)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.base = "http://127.0.0.1:%d" % server.server_address[1]

    def put(self):
        body = json.dumps({"ticket": "Fix the typo.\n", "source": base64.b64encode(b"zip").decode()}).encode()
        request = urllib.request.Request(self.base + "/work/8519", data=body, method="PUT")
        try:
            with urllib.request.urlopen(request, timeout=10) as answer:
                return answer.status, json.load(answer)
        except urllib.error.HTTPError as refused:
            with refused:
                return refused.code, json.load(refused)

    def test_answers_each_refused_start_with_its_error_and_its_code(self):
        causes = (
            work.Busy("The work of run number 8519 is open.", "RUN_OPEN"),
            work.Busy("A later ticket replaced run number 8519 in the relay.", "RUN_REPLACED"),
            work.Busy("The relay takes run number 8519 no more.", "RUN_TAKEN"),
            claude_input.NotWaiting("Claude Code is working in terminal main.", "CLAUDE_WORKING"),
            claude_input.NotWaiting("The screen of terminal main does not show an empty input line.", "INPUT_LINE_NOT_EMPTY"),
            claude_input.NotWaiting("A dialog opened in terminal main.", "OPEN_DIALOG"),
            claude_input.NotWaiting("No Claude Code waits for input in terminal main.", "NO_CLAUDE_CODE"),
            claude_input.NotWaiting("Claude Code in terminal main did not start in the folder ~/work.", "WRONG_FOLDER"),
            claude_input.NotWaiting("The relay cannot read the folder of Claude Code in terminal main.", "FOLDER_UNREADABLE"),
            claude_input.NotWaiting("hc get main --json did not answer in 30 seconds.", "TERMINAL_NO_ANSWER"),
        )
        for cause in causes:
            with self.subTest(code=cause.code):
                self.refusing.cause = cause
                self.assertEqual((409, {"error": str(cause), "code": cause.code}), self.put())

    def test_puts_no_code_on_an_answer_that_is_not_a_conflict(self):
        self.refusing.cause = work.BadSource("The source holds no file.")
        self.assertEqual((400, {"error": "The source holds no file."}), self.put())


class ImageTest(unittest.TestCase):
    def test_starts_the_hc_server_and_the_relay_with_no_git_identity(self):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "Dockerfile")) as file:
            image = file.read()
        self.assertIn('CMD ["sh", "-c", "hc server start && exec python3 /usr/local/lib/kore/relay.py"]', image)
        self.assertNotIn("git config --global user.", image)


if __name__ == "__main__":
    unittest.main()
