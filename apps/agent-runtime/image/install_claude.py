import contextlib
import hashlib
import http.client
import json
import os
import re
import signal
import sys
import tempfile
import urllib.parse
import urllib.request

RELEASES = "https://downloads.claude.ai/claude-code-releases"
CHUNK = 1 << 20
ANSWER_SECONDS = 60
MORE_REQUESTS = 5
TOTAL_SECONDS = 240
TRY_AGAIN = 1
WILL_NOT_CHANGE = 3


class Refused(Exception):
    def __init__(self, message, exit_code=TRY_AGAIN):
        super().__init__(message)
        self.exit_code = exit_code


def digest(path):
    hashed = hashlib.sha256()
    try:
        with open(path, "rb") as file:
            while chunk := file.read(CHUNK):
                hashed.update(chunk)
    except FileNotFoundError:
        return None
    return hashed.hexdigest()


def ask(connection, path, start):
    headers = {"User-Agent": "Python-urllib/%s" % urllib.request.__version__}
    if start:
        headers["Range"] = "bytes=%d-" % start
    connection.request("GET", path, headers=headers)
    return connection.getresponse()


def refusal_of_status(url, status):
    if 300 <= status < 400:
        return Refused(
            "The download host sent a redirect (%d) for %s, and the installer follows none. Nothing is installed. "
            "Do not start this agent sandbox; ask the owner of agent-runtime." % (status, url),
            WILL_NOT_CHANGE,
        )
    later = status == 429 or status >= 500
    return Refused(
        "The download host answered %d for %s. Nothing is installed. %s"
        % (
            status,
            url,
            "Start a new agent sandbox later."
            if later
            else "Check version and platform in claude-release.json against the releases of Claude Code.",
        ),
        TRY_AGAIN if later else WILL_NOT_CHANGE,
    )


def release_size(url, answer, start):
    if answer.status not in (200, 206):
        raise refusal_of_status(url, answer.status)
    if answer.length is None:
        raise Refused(
            "The download host gave no Content-Length for %s. Nothing is installed. "
            "Do not start this agent sandbox; ask the owner of agent-runtime." % url,
            WILL_NOT_CHANGE,
        )
    if answer.status == 200:
        return answer.length
    part = re.fullmatch(r"bytes (\d+)-\d+/(\d+)", answer.headers.get("Content-Range", ""))
    return int(part[2]) if part and int(part[1]) == start else None


class Late(Exception):
    pass


def late(signum, frame):
    raise Late


@contextlib.contextmanager
def overall_limit(seconds):
    previous = signal.signal(signal.SIGALRM, late)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)


def receive(answer, file):
    while True:
        try:
            chunk = answer.read1(CHUNK)
        except (OSError, http.client.HTTPException) as failure:
            return failure
        if not chunk:
            return None
        file.write(chunk)


def download(url, file):
    address = urllib.parse.urlsplit(url)
    secured = address.scheme == "https"
    connect = http.client.HTTPSConnection if secured else http.client.HTTPConnection
    size = None
    fault = None
    try:
        with overall_limit(TOTAL_SECONDS):
            for _ in range(1 + MORE_REQUESTS):
                start = file.tell()
                fault = None
                connection = connect(address.netloc, timeout=ANSWER_SECONDS)
                try:
                    try:
                        answer = ask(connection, address.path, start)
                    except (OSError, http.client.HTTPException) as failure:
                        fault = failure
                        break
                    total = release_size(url, answer, start)
                    if answer.status == 200 or total is None:
                        file.seek(0)
                        file.truncate()
                    if total is None:
                        size = None
                        continue
                    size = total
                    before = file.tell()
                    fault = receive(answer, file)
                finally:
                    connection.close()
                if file.tell() >= size or file.tell() == before:
                    break
    except Late:
        fault = "no end after %g seconds" % TOTAL_SECONDS
    if size is not None and file.tell() >= size:
        return
    if size is not None:
        raise Refused(
            "The download from %s stopped %d bytes early%s. Nothing is installed. Start a new agent sandbox."
            % (url, size - file.tell(), ", and the last request failed: %s" % fault if fault else "")
        )
    if fault:
        raise Refused(
            "The download from %s failed: %s. Nothing is installed. "
            "Check that the egress list permits its host, then start a new agent sandbox." % (url, fault)
        )
    raise Refused(
        "The download host sent no usable answer for %s: no answer held the part that the installer asked for. "
        "Nothing is installed. Ask the owner of agent-runtime." % url
    )


def place(url, sha256, target):
    handle, partial = tempfile.mkstemp(dir=os.path.dirname(target))
    try:
        with os.fdopen(handle, "wb") as file:
            download(url, file)
        found = digest(partial)
        if found != sha256:
            raise Refused(
                "The download from %s is not the pinned one: its sha256 is %s and git holds %s. "
                "Nothing is installed. Do not start this agent sandbox; ask the owner of agent-runtime."
                % (url, found, sha256),
                WILL_NOT_CHANGE,
            )
        os.chmod(partial, 0o755)
        os.replace(partial, target)
    finally:
        if os.path.exists(partial):
            os.remove(partial)


def install(pin, target, releases=RELEASES):
    try:
        os.makedirs(os.path.dirname(target), exist_ok=True)
        if digest(target) == pin["sha256"]:
            return
        if os.path.lexists(target):
            os.remove(target)
        place("%s/%s/%s/claude" % (releases, pin["version"], pin["platform"]), pin["sha256"], target)
    except OSError as failure:
        raise Refused(
            "Cannot write %s: %s. Nothing is installed. Check that the disk of the agent sandbox has free space "
            "and that its home is writable, then start a new agent sandbox." % (target, failure)
        ) from None


def main(releases=RELEASES):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "claude-release.json")) as file:
        pin = json.load(file)
    target = os.path.join(os.path.expanduser("~"), ".local", "bin", "claude")
    try:
        install(pin, target, releases)
    except Refused as refused:
        print(refused, file=sys.stderr)
        sys.exit(refused.exit_code)
    print("Claude Code %s is at %s." % (pin["version"], target))


if __name__ == "__main__":
    main()
