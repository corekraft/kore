import base64
import json
import os
import socket
import stat
import tempfile
import threading
import time
import unittest
from unittest import mock
import urllib.error
import urllib.parse
import urllib.request

import relay
import ws

FAKE_HC = """#!/bin/sh
case "$1" in
  exec) while [ "$1" != -- ]; do shift; done; shift; exec "$@" ;;
  get) [ -f "$HC_STATE/$2" ] ;;
  stop|kill) rm -f "$HC_STATE/$2" ;;
  run) [ "$6" != broken ] || { echo "no hc server" >&2; exit 1; }; echo "$*" >> "$HC_STATE/runs"; touch "$HC_STATE/$6" ;;
  attach) echo $$ > "$HC_STATE/attached"; stty size; stty -echo; read line; echo "got:$line in $2"; read line; stty size ;;
esac
"""


def connect(url):
    parts = urllib.parse.urlsplit(url)
    stream = socket.create_connection((parts.hostname, parts.port), timeout=60)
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
    return connection


def ended(path):
    with open(path) as file:
        return not os.path.exists("/proc/" + file.read().strip())


class RelayTest(unittest.TestCase):
    def setUp(self):
        self.state = tempfile.TemporaryDirectory()
        fake = os.path.join(self.state.name, "hc")
        with open(fake, "w") as file:
            file.write(FAKE_HC)
        os.chmod(fake, stat.S_IRWXU)
        os.environ["HC_STATE"] = self.state.name
        self.server = relay.server(("127.0.0.1", 0), fake)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = "http://127.0.0.1:%d" % self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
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

    def test_refuses_a_terminal_that_it_cannot_open_and_says_why(self):
        for name, why in (("--help", "Send a name"), ("broken", "no hc server")):
            with self.assertRaises(ValueError) as refused:
                connect(self.base + "/terminal?name=" + name)
            self.assertIn(why, str(refused.exception))

    def test_ends_the_attach_when_output_cannot_be_sent_and_keeps_the_shell(self):
        with mock.patch.object(ws.Connection, "send", side_effect=OSError):
            connection = connect(self.base + "/terminal?name=proof")
            path = os.path.join(self.state.name, "attached")
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline and not (os.path.exists(path) and ended(path)):
                time.sleep(0.05)
            self.assertTrue(ended(path), "hc attach still runs")
            connection.close()
        self.assertTrue(os.path.exists(os.path.join(self.state.name, "proof")))
