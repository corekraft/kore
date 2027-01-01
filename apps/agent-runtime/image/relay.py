import base64
import contextlib
import errno
import fcntl
import io
import json
import os
import re
import select
import signal
import socket
import struct
import subprocess
import sys
import termios
import threading
import time
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import claude_input
import work
import ws

NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,62}")
PING_SECONDS = 30
READ_SECONDS = 90
COMMAND_SECONDS = 600
COMMAND_DEADLINE = COMMAND_SECONDS + 30
HC_SECONDS = 30
STOP_SECONDS = 5
BODY_LIMIT = 65536
FULL_DISK = (errno.ENOSPC, errno.EDQUOT, errno.EROFS)
WORK_LIMIT = 32 * 1024 * 1024
WORK_PATH = re.compile(r"/work/([1-9][0-9]{0,9})")
WORK_CLOSE_PATH = re.compile(r"/work/([1-9][0-9]{0,9})/close")
OUTPUT_LIMIT = 512 * 1024
CONNECTIONS = 16
DRAIN_SECONDS = 2
DRAIN_LIMIT = WORK_LIMIT + BODY_LIMIT
REFUSAL_SEND_SECONDS = 1
REAP_SECONDS = 0.1
CHILDREN_LOCK = threading.Lock()
CHILDREN = set()
REAPING = False


class Process(subprocess.Popen):
    def __init__(self, *arguments, **options):
        with CHILDREN_LOCK:
            super().__init__(*arguments, **options)
            CHILDREN.add(self.pid)

    def _handle_exitstatus(self, status):
        with CHILDREN_LOCK:
            CHILDREN.discard(self.pid)
        super()._handle_exitstatus(status)


subprocess.Popen = Process


class WorkFolderError(Exception):
    pass


class UnreadableState(Exception):
    pass


class Reader(io.RawIOBase):
    def __init__(self, stream, seconds):
        self.stream = stream
        self.seconds = seconds
        self.arm()

    def arm(self):
        self.deadline = time.monotonic() + self.seconds

    def readable(self):
        return True

    def readinto(self, buffer):
        left = self.deadline - time.monotonic()
        if left <= 0 or not select.select([self.stream], [], [], left)[0]:
            raise TimeoutError("nothing whole arrived in %s seconds. Send whole frames, and answer the pings." % self.seconds)
        return self.stream.recv_into(buffer)


class Relay(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    hc = "hc"

    def setup(self):
        self.timeout = READ_SECONDS
        super().setup()
        self.rfile.close()
        self.reader = Reader(self.connection, READ_SECONDS)
        self.rfile = io.BufferedReader(self.reader)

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
        close = WORK_CLOSE_PATH.fullmatch(self.path)
        if close is not None:
            return self.close_work(int(close[1]))
        size = length(self.headers.get("Content-Length") or "0", BODY_LIMIT)
        if size is None:
            return self.refuse(413, "Send a Content-Length from 0 to %d bytes." % BODY_LIMIT)
        try:
            command = json.loads(self.rfile.read(size))["command"]
        except (ValueError, KeyError, TypeError):
            command = None
        if self.path != "/commands" or not isinstance(command, str):
            return self.refuse(400, 'Send {"command": "<shell command>"} to POST /commands.')
        start = [self.hc, "exec", "--timeout", str(COMMAND_SECONDS), "--", "sh", "-c", command]
        self.answer(200, run(start))

    def do_PUT(self):
        size = length(self.headers.get("Content-Length") or "0", WORK_LIMIT)
        if size is None:
            return self.refuse(413, "Send a Content-Length from 0 to %d bytes. A larger source fails again." % WORK_LIMIT)
        route = WORK_PATH.fullmatch(self.path)
        given = given_work(self.rfile.read(size))
        if route is None or given is None:
            return self.refuse(400, 'Send {"ticket": "<text>", "source": "<base64 of a zip with one top folder>"} to PUT /work/<number>.')
        try:
            said = self.work.start(int(route[1]), *given)
        except (work.Busy, claude_input.NotWaiting) as refused:
            return self.refuse(409, str(refused))
        except work.BadSource as refused:
            return self.refuse(400, str(refused))
        except work.BaseFailed as failed:
            return self.refuse(500, str(failed))
        except work.Damaged as damaged:
            return self.refuse(500, str(damaged))
        except (OSError, subprocess.TimeoutExpired) as failed:
            return self.refuse(500, "The relay cannot start the work: %s. %s, then call again." % (failed, advice(failed)))
        except Exception as defect:
            return self.refuse_for_a_defect(defect)
        self.answer(200, said)

    def do_GET(self):
        route = WORK_PATH.fullmatch(self.path)
        if route:
            return self.give_work(int(route[1]))
        url = urllib.parse.urlsplit(self.path)
        query = dict(urllib.parse.parse_qsl(url.query))
        name = query.get("name", "main")
        key = self.headers.get("Sec-WebSocket-Key")
        if url.path != "/terminal" or not key:
            return self.refuse(400, "Open a websocket on GET /terminal?name=<terminal>.")
        if not NAME.fullmatch(name):
            return self.refuse(400, "Send a name of 1 to 63 letters, digits, - and _ that starts with no -.")
        try:
            failure = self.ensure(name)
        except (WorkFolderError, UnreadableState) as refused:
            return self.refuse(503, str(refused))
        if failure is not None:
            return self.refuse(503, "hc did not start a shell: %s. Run hc server status in the actor." % failure)
        self.send_response(101)
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", ws.accept_key(key))
        self.end_headers()
        self.close_connection = True
        self.attach(name, number(query.get("rows"), 24), number(query.get("cols"), 80))

    def give_work(self, number):
        try:
            found = self.work.read(number)
        except work.Replaced as gone:
            return self.refuse(404, str(gone))
        except work.Damaged as damaged:
            return self.refuse(500, str(damaged))
        except claude_input.HcFailed as failed:
            return self.refuse(500, "The relay cannot read the state of Claude Code: %s. Run hc server status in the sandbox, open terminal main, then call again." % failed)
        except (OSError, subprocess.TimeoutExpired) as failed:
            return self.refuse(500, "The relay cannot read the result: %s. %s, then call again." % (failed, advice(failed)))
        except Exception as defect:
            return self.refuse_for_a_defect(defect)
        if found is None:
            return self.refuse(404, "The relay holds no work of run number %d. Start it with PUT /work/%d." % (number, number))
        self.answer(200, found)

    def close_work(self, number):
        try:
            said = self.work.close(number)
        except work.Replaced as refused:
            return self.refuse(404, str(refused))
        except work.Damaged as damaged:
            return self.refuse(500, str(damaged))
        except Exception as defect:
            return self.refuse_for_a_defect(defect)
        self.answer(200, said)

    def refuse_for_a_defect(self, defect):
        traceback.print_exc()
        said = "The relay has a defect: %s: %s. Its log holds the trace: read terminal main before another call, because the work can have started."
        self.refuse(500, said % (type(defect).__name__, defect))

    def ensure(self, name):
        quiet = {"stdin": subprocess.DEVNULL, "capture_output": True, "timeout": HC_SECONDS}
        try:
            state = terminal_state(subprocess.run([self.hc, "get", name, "--json"], **quiet), name)
            if state == "live":
                return None
            where = []
            if name == claude_input.TERMINAL:
                path = claude_input.work_folder()
                try:
                    os.makedirs(path, exist_ok=True)
                except (FileExistsError, NotADirectoryError) as failed:
                    raise WorkFolderError(
                        "~/work is not a folder: %s. Remove the file in its place, then call again." % failed
                    )
                except PermissionError as failed:
                    raise WorkFolderError("cannot make ~/work: %s. Check its permissions, then call again." % failed)
                where = ["--cwd", path]
            if state == "finished":
                removed = subprocess.run([self.hc, "rm", name], **quiet)
                if removed.returncode:
                    return "the finished terminal %s cannot be removed: %s. Run hc rm %s in the actor, then call again." % (name, tail(removed), name)
            start = [self.hc, "run", "--bg", "--no-parent", "--no-notify", "--name", name, *where, "--", "bash"]
            ran = subprocess.run(start, **quiet)
        except subprocess.TimeoutExpired:
            return "no answer in %s seconds" % HC_SECONDS
        except OSError as failed:
            return str(failed)
        return None if ran.returncode == 0 else tail(ran)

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
        connection = ws.Connection(self.rfile, self.connection.sendall, masks=False, arm=self.reader.arm)
        done = threading.Event()
        threading.Thread(target=keep_alive, args=(connection, done), daemon=True).start()
        typing = threading.Thread(target=type_into, args=(connection, terminal, child, done), daemon=True)
        typing.start()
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
        stop(child)
        typing.join(STOP_SECONDS)
        with contextlib.suppress(OSError):
            self.connection.shutdown(socket.SHUT_RD)
        typing.join()
        os.close(terminal)


def type_into(connection, terminal, child, done):
    try:
        while True:
            opcode, payload = connection.receive()
            if opcode == ws.CLOSE:
                break
            if opcode == ws.BINARY:
                view = memoryview(payload)
                while view:
                    view = view[os.write(terminal, view) :]
            else:
                words = payload.split()
                if len(words) == 3 and words[0] == b"resize":
                    resize(terminal, number(words[1], 24), number(words[2], 80))
    except (TimeoutError, ValueError) as broken:
        with contextlib.suppress(OSError):
            connection.send(ws.CLOSE, struct.pack("!H", 1008) + str(broken).encode()[: ws.MAX_CONTROL - 2])
    except OSError:
        pass
    finally:
        if not done.is_set():
            stop(child)


def stop(child):
    child.send_signal(signal.SIGHUP)
    try:
        child.wait(STOP_SECONDS)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()


def run(argv):
    deadline = time.monotonic() + COMMAND_DEADLINE
    late = False
    cut = set()
    with subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as child:
        held = {child.stdout: bytearray(), child.stderr: bytearray()}
        reading = list(held)
        while reading and not late:
            left = deadline - time.monotonic()
            ready = select.select(reading, [], [], left)[0] if left > 0 else []
            late = not ready
            for pipe in ready:
                data = os.read(pipe.fileno(), 65536)
                if not data:
                    reading.remove(pipe)
                    continue
                room = OUTPUT_LIMIT - len(held[pipe])
                held[pipe] += data[:room]
                if len(data) > room:
                    cut.add(pipe)
        try:
            child.wait(0 if late else max(0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            late = True
            child.kill()
    texts = []
    for pipe, data in held.items():
        text = data.decode(errors="replace")
        texts.append(text + "\n[relay: the output is cut at %d bytes. Write it to a file and read it in parts.]\n" % OUTPUT_LIMIT if pipe in cut else text)
    if late:
        texts[1] += "\n[relay: the command did not end in %s seconds. Run it in a terminal.]\n" % COMMAND_DEADLINE
    return {"stdout": texts[0], "stderr": texts[1], "exitCode": child.returncode}


def keep_alive(connection, done):
    while not done.wait(PING_SECONDS):
        try:
            connection.send(ws.PING)
        except OSError:
            return


def length(text, limit):
    return int(text) if text.isascii() and text.isdigit() and int(text) <= limit else None


def terminal_state(answer, name):
    if answer.returncode:
        found = decoded(answer.stderr)
        error = found.get("error") if isinstance(found, dict) else None
        if isinstance(error, dict) and error.get("kind") == "not_found":
            return "missing"
        raise UnreadableState(
            "hc get %s --json failed. Run hc get %s --json in the actor, fix what it reports, then call again." % (name, name)
        )
    found = decoded(answer.stdout)
    if not isinstance(found, dict):
        raise UnreadableState(
            "hc get %s --json did not print a JSON object. Run hc get %s --json in the actor and check its output, then call again." % (name, name)
        )
    if found.get("state") not in ("live", "finished"):
        raise UnreadableState(
            "hc get %s --json printed a state that the relay does not know. The relay knows live and finished. Run hc get %s --json in the actor, fix the terminal, then call again." % (name, name)
        )
    return found["state"]


def decoded(text):
    try:
        return json.loads(text)
    except (TypeError, ValueError, RecursionError):
        return None


def tail(answer):
    return answer.stderr.decode(errors="replace").strip()[-300:]


def advice(failed):
    full = getattr(failed, "errno", None) in FULL_DISK
    return "Free the disk of the sandbox" if full else "Remove the cause that it names, under ~/ticket"


def given_work(body):
    try:
        given = json.loads(body)
        ticket = given["ticket"]
        ticket.encode()
        return ticket, base64.b64decode(given["source"], validate=True)
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
        return None


def number(text, default):
    try:
        return max(1, min(int(text), 1000))
    except (TypeError, ValueError):
        return default


def resize(terminal, rows, cols):
    fcntl.ioctl(terminal, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, handler):
        super().__init__(address, handler)
        self.connections = CONNECTIONS
        self.slots = threading.BoundedSemaphore(CONNECTIONS)
        self.refusals = threading.BoundedSemaphore(CONNECTIONS)

    def process_request(self, request, client_address):
        if self.slots.acquire(blocking=False):
            return super().process_request(request, client_address)
        request.settimeout(REFUSAL_SEND_SECONDS)
        if not self.refusals.acquire(blocking=False):
            return self.refuse_at_once(request)
        threading.Thread(target=self.refuse_above_the_limit, args=(request,), daemon=True).start()

    def refuse_at_once(self, request):
        with contextlib.suppress(OSError):
            request.sendall(self.refusal())
        self.shutdown_request(request)

    def refuse_above_the_limit(self, request):
        try:
            with contextlib.suppress(OSError):
                request.sendall(self.refusal())
                request.shutdown(socket.SHUT_WR)
                drop(request, DRAIN_SECONDS, DRAIN_LIMIT)
            self.shutdown_request(request)
        finally:
            self.refusals.release()

    def refusal(self):
        error = "The relay serves %d connections at one time. Close one, then try again." % self.connections
        body = json.dumps({"error": error}).encode()
        head = "HTTP/1.1 503 Service Unavailable\r\nContent-Length: %d\r\nConnection: close\r\n\r\n" % len(body)
        return head.encode() + body

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


def drop(stream, seconds, limit):
    reader = Reader(stream, seconds)
    room = memoryview(bytearray(65536))
    while limit > 0 and (count := reader.readinto(room[:limit])):
        limit -= count


def ended_children():
    own = os.getpid()
    for entry in os.listdir("/proc"):
        if not entry.isdigit():
            continue
        try:
            with open("/proc/%s/stat" % entry, "rb") as file:
                text = file.read()
        except OSError:
            continue
        close = text.rfind(b")")
        if close < 0:
            continue
        fields = text[close + 2 :].split()
        if len(fields) > 1 and fields[0] == b"Z" and int(fields[1]) == own:
            yield int(entry)


def reap_ended():
    with CHILDREN_LOCK:
        for pid in ended_children():
            if pid in CHILDREN:
                continue
            with contextlib.suppress(OSError):
                os.waitpid(pid, os.WNOHANG)


def reap_forever():
    while True:
        reap_ended()
        time.sleep(REAP_SECONDS)


def start_reaping():
    global REAPING
    with CHILDREN_LOCK:
        if REAPING:
            return
        REAPING = True
    threading.Thread(target=reap_forever, daemon=True).start()


def server(address, hc, ticket_work=None):
    ticket_work = ticket_work or work.Work(os.path.expanduser("~/ticket"))
    handler = type("BoundRelay", (Relay,), {"hc": hc, "work": ticket_work})
    start_reaping()
    return Server(address, handler)


if __name__ == "__main__":
    server(("0.0.0.0", int(sys.argv[1]) if len(sys.argv) > 1 else 80), "hc").serve_forever()
