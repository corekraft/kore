import base64
import os
import shutil
import signal
import socket
import sys
import termios
import threading
import tty
import urllib.parse

import ws


class Refused(Exception):
    pass


def connect(url):
    parts = urllib.parse.urlsplit(url)
    stream = socket.create_connection((parts.hostname, parts.port or 80), timeout=60)
    path = parts.path + ("?" + parts.query if parts.query else "")
    key = base64.b64encode(os.urandom(16)).decode()
    stream.sendall(
        (
            "GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: %s\r\n\r\n" % (path, parts.netloc, key)
        ).encode()
    )
    reader = stream.makefile("rb")
    status = reader.readline().decode("latin-1").strip()
    headers = {}
    for line in iter(reader.readline, b"\r\n"):
        if not line:
            break
        name, _, value = line.decode("latin-1").partition(":")
        headers[name.strip().lower()] = value.strip()
    if status.split(" ")[1:2] != ["101"] or headers.get("sec-websocket-accept") != ws.accept_key(key):
        body = reader.read(int(headers.get("content-length", 0))).decode(errors="replace")
        reader.close()
        stream.close()
        raise Refused("The terminal did not open: %s %s" % (status or "no answer", body))
    stream.settimeout(None)
    connection = ws.Connection(reader, stream.sendall, masks=True)
    connection.close = lambda: (reader.close(), stream.close())
    return connection


def with_size(url):
    size = shutil.get_terminal_size()
    return "%s%srows=%d&cols=%d" % (url, "&" if "?" in url else "?", size.lines, size.columns)


def type_from_stdin(connection):
    try:
        while True:
            data = os.read(0, 65536)
            if not data:
                break
            connection.send(ws.BINARY, data)
        connection.send(ws.CLOSE)
    except OSError:
        pass


def main(url):
    connection = connect(with_size(url))

    def resized(*_):
        size = shutil.get_terminal_size()
        connection.send(ws.TEXT, b"resize %d %d" % (size.lines, size.columns))

    before = termios.tcgetattr(0) if os.isatty(0) else None
    try:
        if before:
            tty.setraw(0)
            signal.signal(signal.SIGWINCH, resized)
        threading.Thread(target=type_from_stdin, args=(connection,), daemon=True).start()
        while True:
            opcode, payload = connection.receive()
            if opcode == ws.CLOSE:
                break
            os.write(1, payload)
    finally:
        if before:
            termios.tcsetattr(0, termios.TCSADRAIN, before)
    print("\r\nThe terminal is detached. Run the same command to attach again.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(
            "python3 demo/substrate/terminal/attach.py http://127.0.0.1:<port>/<terminal path>\n"
            "Detach with ctrl+\\."
        )
    try:
        main(sys.argv[1])
    except (Refused, OSError) as failure:
        sys.exit(str(failure))
