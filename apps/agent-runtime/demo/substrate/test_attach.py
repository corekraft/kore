import io
import os
import signal
import socket
import termios
import threading
import unittest
from contextlib import redirect_stderr
from unittest import mock

import attach
import ws


class Service:
    def __init__(self, script, refusal=None):
        self.script = script
        self.refusal = refusal
        self.request = ""
        self.listener = socket.create_server(("127.0.0.1", 0))
        self.url = "http://127.0.0.1:%d" % self.listener.getsockname()[1]
        self.thread = threading.Thread(target=self.serve, daemon=True)
        self.thread.start()

    def serve(self):
        stream = self.listener.accept()[0]
        stream.settimeout(10)
        with stream, stream.makefile("rb") as reader:
            head = [line.decode() for line in iter(reader.readline, b"\r\n")]
            self.request = "".join(head)
            if self.refusal:
                status, body = self.refusal
                answer = "HTTP/1.1 %s\r\nTransfer-Encoding: chunked\r\n\r\n%x\r\n%s\r\n0\r\n\r\n"
                answer %= (status, len(body), body)
                return stream.sendall(answer.encode())
            key = next(line.split(":")[1].strip() for line in head if line.startswith("Sec-WebSocket-Key"))
            answer = "HTTP/1.1 101 Switching\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: %s\r\n\r\n"
            stream.sendall((answer % ws.accept_key(key)).encode())
            self.script(ws.Connection(reader, stream.sendall, masks=False))

    def close(self):
        self.thread.join(10)
        self.listener.close()


class AttachTest(unittest.TestCase):
    def setUp(self):
        self.screen_end, self.screen = os.pipe()
        self.typed, self.keyboard = os.pipe()
        self.size = mock.patch.dict(os.environ, {"LINES": "31", "COLUMNS": "101"})
        self.size.start()
        self.received = []

    def tearDown(self):
        self.size.stop()
        for end in (self.screen_end, self.screen, self.keyboard, self.typed):
            os.close(end)

    def attach(self, service, source=None, *words):
        said = io.StringIO()
        self.addCleanup(service.close)
        with redirect_stderr(said):
            attach.attach(service.url, "sandbox-7", *words, source=source or self.typed, screen=self.screen)
        return said.getvalue()

    def shown(self):
        return os.read(self.screen_end, 65536)

    def test_opens_the_named_terminal_of_the_sandbox_with_the_size_of_the_window(self):
        service = Service(lambda connection: connection.send(ws.CLOSE))

        self.attach(service, None, "writer")

        line = service.request.splitlines()[0]
        path = "/api/v1/agent-sandboxes/sandbox-7/terminal?name=writer&rows=31&cols=101"
        self.assertEqual("GET %s HTTP/1.1" % path, line)

    def test_passes_typed_bytes_to_the_terminal_and_shows_what_it_answers(self):
        def echo(connection):
            opcode, payload = connection.receive()
            self.received.append((opcode, payload))
            connection.send(ws.BINARY, b"got " + payload)
            connection.send(ws.CLOSE)

        os.write(self.keyboard, b"made-up marker\n")

        said = self.attach(Service(echo))

        self.assertEqual([(ws.BINARY, b"made-up marker\n")], self.received)
        self.assertEqual(b"got made-up marker\n", self.shown())
        self.assertIn("The terminal is detached.", said)
        self.assertNotIn("made-up", said)

    def test_sends_the_new_size_when_the_window_changes_and_restores_the_window(self):
        master, window = os.openpty()
        before = termios.tcgetattr(window)

        def resize(connection):
            connection.send(ws.BINARY, b"ready")
            os.read(self.screen_end, 5)
            os.environ.update(LINES="40", COLUMNS="90")
            os.kill(os.getpid(), signal.SIGWINCH)
            self.received.append(connection.receive())
            connection.send(ws.CLOSE)

        self.attach(Service(resize), window)

        self.assertEqual([(ws.TEXT, b"resize 40 90")], self.received)
        self.assertEqual(before, termios.tcgetattr(window))
        os.close(master)

    def test_shows_why_the_terminal_did_not_open(self):
        body = '{"code":"NOT_THE_HOLDER","message":"Ask the holder."}'
        service = Service(None, refusal=("403 Forbidden", body))

        with self.assertRaises(attach.Refused) as refused:
            self.attach(service)

        self.assertEqual("The terminal did not open: HTTP/1.1 403 Forbidden " + body, str(refused.exception))

    def test_refuses_an_address_that_is_not_http_and_sends_nothing(self):
        for url in ("https://127.0.0.1:8080", "127.0.0.1:8080", "http://"):
            with self.assertRaises(attach.Refused) as refused:
                attach.attach(url, "sandbox-7", source=self.typed, screen=self.screen)

            self.assertIn("Send http://127.0.0.1:<port>, the address of your port-forward", str(refused.exception))


if __name__ == "__main__":
    unittest.main()
