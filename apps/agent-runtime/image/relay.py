import fcntl
import json
import os
import re
import signal
import struct
import subprocess
import sys
import termios
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import ws

NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,62}")
PING_SECONDS = 30
COMMAND_SECONDS = 600
BODY_LIMIT = 65536


class Relay(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    hc = "hc"

    def log_message(self, format, *args):
        pass

    def refuse(self, status, message):
        self.answer(status, {"error": message})

    def answer(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)
        self.close_connection = True

    def do_POST(self):
        size = length(self.headers.get("Content-Length") or "0")
        if size is None:
            return self.refuse(413, "Send a Content-Length from 0 to %d bytes." % BODY_LIMIT)
        try:
            command = json.loads(self.rfile.read(size))["command"]
        except (ValueError, KeyError, TypeError):
            command = None
        if self.path != "/commands" or not isinstance(command, str):
            return self.refuse(400, 'Send {"command": "<shell command>"} to POST /commands.')
        ran = subprocess.run(
            [self.hc, "exec", "--timeout", str(COMMAND_SECONDS), "--", "sh", "-c", command],
            capture_output=True,
            text=True,
            errors="replace",
        )
        self.answer(200, {"stdout": ran.stdout, "stderr": ran.stderr, "exitCode": ran.returncode})

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        query = dict(urllib.parse.parse_qsl(url.query))
        name = query.get("name", "main")
        key = self.headers.get("Sec-WebSocket-Key")
        if url.path != "/terminal" or not key:
            return self.refuse(400, "Open a websocket on GET /terminal?name=<terminal>.")
        if not NAME.fullmatch(name):
            return self.refuse(400, "Send a name of 1 to 63 letters, digits, - and _ that starts with no -.")
        failure = self.ensure(name)
        if failure is not None:
            return self.refuse(503, "hc did not start a shell: %s. Run hc server status in the actor." % failure)
        self.send_response(101)
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", ws.accept_key(key))
        self.end_headers()
        self.close_connection = True
        self.attach(name, number(query.get("rows"), 24), number(query.get("cols"), 80))

    def ensure(self, name):
        quiet = {"stdin": subprocess.DEVNULL, "capture_output": True}
        if subprocess.run([self.hc, "get", name], **quiet).returncode == 0:
            return None
        start = [self.hc, "run", "--bg", "--no-parent", "--no-notify", "--name", name, "--", "bash"]
        ran = subprocess.run(start, **quiet)
        return None if ran.returncode == 0 else ran.stderr.decode(errors="replace").strip()[-300:]

    def attach(self, name, rows, cols):
        terminal, inner = os.openpty()
        resize(terminal, rows, cols)
        child = subprocess.Popen(
            ["setsid", "-c", self.hc, "attach", name],
            stdin=inner,
            stdout=inner,
            stderr=inner,
            env={**os.environ, "TERM": os.environ.get("TERM") or "xterm-256color"},
        )
        os.close(inner)
        connection = ws.Connection(self.rfile, self.connection.sendall, masks=False)
        done = threading.Event()
        threading.Thread(target=keep_alive, args=(connection, done), daemon=True).start()
        threading.Thread(target=type_into, args=(connection, terminal, child, done), daemon=True).start()
        try:
            while True:
                data = os.read(terminal, 65536)
                if not data:
                    break
                connection.send(ws.BINARY, data)
        except OSError:
            pass
        try:
            connection.send(ws.CLOSE)
        except OSError:
            pass
        done.set()
        child.send_signal(signal.SIGHUP)
        child.wait()
        os.close(terminal)


def type_into(connection, terminal, child, done):
    try:
        while True:
            opcode, payload = connection.receive()
            if opcode == ws.CLOSE:
                break
            if opcode == ws.BINARY:
                os.write(terminal, payload)
            else:
                words = payload.split()
                if len(words) == 3 and words[0] == b"resize":
                    resize(terminal, number(words[1], 24), number(words[2], 80))
    except (OSError, ValueError):
        pass
    if not done.is_set():
        child.send_signal(signal.SIGHUP)


def keep_alive(connection, done):
    while not done.wait(PING_SECONDS):
        try:
            connection.send(ws.PING)
        except OSError:
            return


def length(text):
    return int(text) if text.isascii() and text.isdigit() and int(text) <= BODY_LIMIT else None


def number(text, default):
    try:
        return max(1, min(int(text), 1000))
    except (TypeError, ValueError):
        return default


def resize(terminal, rows, cols):
    fcntl.ioctl(terminal, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def server(address, hc):
    handler = type("BoundRelay", (Relay,), {"hc": hc})
    bound = ThreadingHTTPServer(address, handler)
    bound.daemon_threads = True
    return bound


if __name__ == "__main__":
    server(("0.0.0.0", int(sys.argv[1]) if len(sys.argv) > 1 else 80), "hc").serve_forever()
