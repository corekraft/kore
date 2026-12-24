import hashlib
import http.client
import json
import os
import sys
import tempfile
import urllib.error
import urllib.request

RELEASES = "https://downloads.claude.ai/claude-code-releases"
CHUNK = 1 << 20
ANSWER_SECONDS = 60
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


def download(url):
    try:
        direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with direct.open(url, timeout=ANSWER_SECONDS) as answer:
            while chunk := answer.read(CHUNK):
                yield chunk
            if answer.length:
                raise Refused(
                    "The download from %s stopped %d bytes early. Nothing is installed. "
                    "Start a new agent sandbox." % (url, answer.length)
                )
    except urllib.error.HTTPError as answer:
        later = answer.code == 429 or answer.code >= 500
        raise Refused(
            "The download host answered %d for %s. Nothing is installed. %s"
            % (
                answer.code,
                url,
                "Start a new agent sandbox later."
                if later
                else "Check version and platform in claude-release.json against the releases of Claude Code.",
            ),
            TRY_AGAIN if later else WILL_NOT_CHANGE,
        ) from None
    except (OSError, http.client.HTTPException) as failure:
        raise Refused(
            "The download from %s failed: %s. Nothing is installed. "
            "Check that the egress list permits its host, then start a new agent sandbox." % (url, failure)
        ) from None


def place(url, sha256, target):
    handle, partial = tempfile.mkstemp(dir=os.path.dirname(target))
    try:
        hashed = hashlib.sha256()
        with os.fdopen(handle, "wb") as file:
            for chunk in download(url):
                hashed.update(chunk)
                file.write(chunk)
        if hashed.hexdigest() != sha256:
            raise Refused(
                "The download from %s is not the pinned one: its sha256 is %s and git holds %s. "
                "Nothing is installed. Do not start this agent sandbox; ask the owner of agent-runtime."
                % (url, hashed.hexdigest(), sha256),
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
