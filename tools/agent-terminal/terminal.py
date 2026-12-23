import base64
import contextlib
import fcntl
import http.client
import os
import select
import signal
import struct
import sys
import termios
import tty
import urllib.parse

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "apps", "agent-runtime", "image"))

import access
import ws

NAME = "main"
SIZE = (24, 80)
CHUNK = 65536
POLL_SECONDS = 0.1
SILENT_SECONDS = 90
PAUSE_SECONDS = 2
ATTEMPTS = 30
NOT_REACHED = (502, 503, 504)
CUT = "The connection was cut. Connecting to the same agent sandbox again."
SILENT = (
    "The terminal ended: nothing came from the service for %d seconds. Connecting to the same agent sandbox again."
    % SILENT_SECONDS
)


class Unanswered(access.Refused):
    pass


class Waiting(Exception):
    pass


class Unbuffered:
    def __init__(self, stream):
        self.stream = stream

    def makefile(self, mode):
        return self.stream.makefile(mode, buffering=0)


class Reader:
    def __init__(self, stream, clock):
        self.stream = stream
        self.clock = clock
        self.heard = clock()
        self.spoke = False
        self.ended = False

    def arm(self):
        if not self.stream.pending() and not select.select([self.stream], [], [], 0)[0]:
            raise Waiting

    def read(self, size):
        data = bytearray()
        while len(data) < size:
            piece = self.stream.recv(size - len(data))
            if not piece:
                self.ended = True
                break
            self.heard = self.clock()
            self.spoke = True
            data += piece
        return bytes(data)


def window(keys):
    rows, cols = struct.unpack("HHHH", fcntl.ioctl(keys, termios.TIOCGWINSZ, bytes(8)))[:2]
    return rows or SIZE[0], cols or SIZE[1]


def connect(client, sandbox, token, size, clock):
    path = "%s/api/v1/agent-sandboxes/%s/terminal?name=%s&rows=%d&cols=%d" % (
        client.path,
        urllib.parse.quote(sandbox, safe=""),
        NAME,
        *size,
    )
    try:
        stream = client.open()
    except access.Refused as failure:
        raise Unanswered(str(failure)) from None
    reader = Reader(stream, clock)
    key = base64.b64encode(os.urandom(16)).decode()
    request = [
        "GET %s HTTP/1.1" % path,
        "Host: " + client.netloc,
        "Authorization: Bearer " + token,
        "Upgrade: websocket",
        "Connection: Upgrade",
        "Sec-WebSocket-Version: 13",
        "Sec-WebSocket-Key: " + key,
    ]
    try:
        stream.sendall(("\r\n".join(request) + "\r\n\r\n").encode())
        answer = http.client.HTTPResponse(Unbuffered(stream))
        answer.begin()
        if answer.status == 101 and answer.getheader("Sec-WebSocket-Accept") == ws.accept_key(key):
            return stream, reader
        view = access.json_object(answer.read())
    except (OSError, http.client.HTTPException) as failure:
        stream.close()
        raise Unanswered("%s did not open the terminal: %s. Run the command again." % (client.host, failure)) from None
    stream.close()
    refusal = Unanswered if answer.status in NOT_REACHED else access.Refused
    raise refusal(
        "The service answered %d %s and opened no terminal. %s"
        % (answer.status, view.get("code"), view.get("message", "Run the command again."))
    )


def write_all(screen, data):
    while data:
        data = data[os.write(screen, data) :]


def carry(stream, reader, keys, screen, resized, clock):
    connection = ws.Connection(reader, stream.sendall, masks=True, arm=reader.arm)
    try:
        while clock() - reader.heard <= SILENT_SECONDS:
            if resized:
                resized.clear()
                connection.send(ws.TEXT, b"resize %d %d" % window(keys))
            ready = select.select([stream, keys], [], [], 0 if stream.pending() else POLL_SECONDS)[0]
            if keys in ready:
                typed = os.read(keys, CHUNK)
                if not typed:
                    connection.send(ws.CLOSE)
                    return True
                connection.send(ws.BINARY, typed)
            if stream in ready or stream.pending():
                try:
                    opcode, payload = connection.receive()
                except Waiting:
                    continue
                if opcode == ws.CLOSE:
                    if reader.ended:
                        return False
                    with contextlib.suppress(OSError):
                        connection.send(ws.CLOSE)
                    return True
                write_all(screen, payload)
    except (OSError, ValueError):
        pass
    return False


def session(client, sandbox, token, keys, screen, say, clock, pause):
    normal = termios.tcgetattr(keys)
    resized = []

    def stop(number, frame):
        sys.exit("The command was stopped. The agent sandbox keeps the terminal.")

    handlers = {signal.SIGTERM: stop, signal.SIGHUP: stop, signal.SIGWINCH: lambda *_: resized.append(True)}
    before = {number: signal.signal(number, handler) for number, handler in handlers.items()}
    try:
        connected = False
        cuts = 0
        while True:
            told = CUT
            try:
                tty.setraw(keys, termios.TCSADRAIN)
                stream, reader = connect(client, sandbox, token, window(keys), clock)
                connected = True
                with stream:
                    if carry(stream, reader, keys, screen, resized, clock):
                        return
                if clock() - reader.heard > SILENT_SECONDS:
                    told = SILENT
                if reader.spoke:
                    cuts = 0
            except Unanswered:
                if not connected:
                    raise
            finally:
                termios.tcsetattr(keys, termios.TCSADRAIN, normal)
            cuts += 1
            if cuts > ATTEMPTS:
                raise access.Refused(
                    "The connection was cut %d times in a row. Run the command again: the agent sandbox keeps "
                    "the terminal." % cuts
                )
            say(told)
            pause(PAUSE_SECONDS)
    finally:
        for number, handler in before.items():
            signal.signal(number, handler)
