import base64
import http.client
import os
import shutil
import signal
import socket
import sys
import termios
import threading
import tty
import urllib.parse

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "image"))

import ws

USAGE = """python3 apps/agent-runtime/demo/substrate/attach.py http://127.0.0.1:<port> <sandbox id> [terminal name]
Detach with ctrl+\\."""


class Refused(Exception):
    pass


def connect(url, path):
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "http" or not parts.hostname:
        raise Refused(
            "This client cannot open %s. Send http://127.0.0.1:<port>, the address of your port-forward "
            "to agent-runtime." % url
        )
    stream = socket.create_connection((parts.hostname, parts.port or 80), timeout=60)
    key = base64.b64encode(os.urandom(16)).decode()
    request = "GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
    request += "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: %s\r\n\r\n"
    stream.sendall((request % (path, parts.netloc, key)).encode())
    answer = http.client.HTTPResponse(stream)
    answer.begin()
    if answer.status != 101 or answer.getheader("Sec-WebSocket-Accept") != ws.accept_key(key):
        body = answer.read().decode(errors="replace")
        answer.close()
        stream.close()
        raise Refused("The terminal did not open: HTTP/1.1 %d %s %s" % (answer.status, answer.reason, body))
    stream.settimeout(None)
    return ws.Connection(answer.fp, stream.sendall, masks=True), answer, stream


def send(connection, opcode, payload=b""):
    try:
        connection.send(opcode, payload)
    except OSError:
        pass


def type_from(source, connection):
    try:
        while data := os.read(source, 65536):
            connection.send(ws.BINARY, data)
    except OSError:
        pass
    send(connection, ws.CLOSE)


def show(screen, connection):
    while True:
        opcode, payload = connection.receive()
        if opcode == ws.CLOSE:
            return
        while payload:
            payload = payload[os.write(screen, payload) :]


def attach(url, sandbox, name="main", source=0, screen=1):
    size = shutil.get_terminal_size()
    path = "/api/v1/agent-sandboxes/%s/terminal?name=%s&rows=%d&cols=%d" % (
        urllib.parse.quote(sandbox, safe=""),
        urllib.parse.quote(name, safe=""),
        size.lines,
        size.columns,
    )
    connection, answer, stream = connect(url, path)

    def resized(*_):
        new = shutil.get_terminal_size()
        message = b"resize %d %d" % (new.lines, new.columns)
        threading.Thread(target=send, args=(connection, ws.TEXT, message), daemon=True).start()

    before = termios.tcgetattr(source) if os.isatty(source) else None
    handler = None
    try:
        if before:
            tty.setraw(source)
            handler = signal.signal(signal.SIGWINCH, resized)
        threading.Thread(target=type_from, args=(source, connection), daemon=True).start()
        show(screen, connection)
    finally:
        if before:
            signal.signal(signal.SIGWINCH, handler)
            termios.tcsetattr(source, termios.TCSADRAIN, before)
        answer.close()
        stream.close()
    print("\r\nThe terminal is detached. Run the same command to attach again.", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit(USAGE)
    try:
        attach(*sys.argv[1:])
    except (Refused, OSError, ValueError, http.client.HTTPException) as failure:
        sys.exit(str(failure))
