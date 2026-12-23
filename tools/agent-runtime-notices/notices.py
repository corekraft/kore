import argparse
import json
import os
import re
import shlex
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

UNREADABLE_LIMIT = timedelta(minutes=15)
COMMAND_SECONDS = 60
LINE_LIMIT = 500
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}")
ACT = "End the session in the account settings."
DEFAULT_SENDS = ["hc send owner-main", "hc send owner-relay"]


class ListUnreadable(Exception):
    pass


class SendFailed(Exception):
    pass


class InboxFailed(Exception):
    pass


class Watcher:
    def __init__(self, read, append, senders, state_path, clock):
        self.read = read
        self.append = append
        self.senders = senders
        self.state_path = state_path
        self.clock = clock

    def check(self):
        state = self._load()
        now = self.clock()
        try:
            listed = self._parse(self.read())
        except ListUnreadable:
            return self._unreadable(state, now)
        state["unreadableSince"] = None
        state["outageWritten"] = False
        failed = []
        for notice in listed["notices"]:
            told = [notice["sandboxId"], notice["message"]]
            if told not in state["written"]:
                failed += self._write(state, now, notice["sandboxId"], notice["message"])
                state["written"].append(told)
                self._save(state)
        present = {one["id"] for one in listed["sandboxes"]}
        signed_out = {one["id"] for one in listed["ended"] if one["signedOut"]}
        named = {name for name, _ in state["written"]}
        for name in state["marked"]:
            if name not in present and name not in signed_out and name not in named:
                message = f"it is gone and its sign-out is not confirmed. {ACT}"
                failed += self._write(state, now, name, message)
                state["written"].append([name, message])
                self._save(state)
        state["marked"] = sorted(one["id"] for one in listed["sandboxes"] if one["signIn"])
        state["list"] = listed
        self._save(state)
        return failed

    def _unreadable(self, state, now):
        since = state["unreadableSince"] or now.isoformat()
        state["unreadableSince"] = since
        failed = []
        if not state["outageWritten"] and now - datetime.fromisoformat(since) >= UNREADABLE_LIMIT:
            names = ", ".join(state["marked"]) or "of each marked one"
            message = f"the sign-out is not confirmed, because the list cannot be read. {ACT}"
            failed = self._write(state, now, names, message, checked=True)
            state["outageWritten"] = True
        self._save(state)
        return failed

    def _write(self, state, now, name, message, checked=False):
        if not checked and not NAME.fullmatch(name):
            name = "with a name that is not valid"
        line = f"{now.strftime('%Y-%m-%dT%H:%M:%SZ')} agent sandbox {name}: {' '.join(message.split())}"
        line = line[:LINE_LIMIT]
        try:
            self.append(line)
        except OSError as failure:
            raise InboxFailed(
                f"The entry was not written to the inbox file: {failure}. "
                "Make the file of --inbox writable, then run this again."
            ) from failure
        failed = []
        for sender, send in self.senders:
            try:
                send(line)
            except SendFailed as failure:
                failed.append(f"{sender}: {failure}")
        return failed

    def _parse(self, text):
        try:
            listed = json.loads(text)
            return {
                "sandboxes": [{"id": str(one["id"]), "signIn": bool(one.get("signIn"))} for one in listed["sandboxes"]],
                "notices": [
                    {"sandboxId": str(one["sandboxId"]), "message": str(one["message"])} for one in listed["notices"]
                ],
                "ended": [{"id": str(one["id"]), "signedOut": bool(one["signedOut"])} for one in listed["ended"]],
            }
        except (ValueError, KeyError, TypeError, AttributeError) as failure:
            raise ListUnreadable(f"the answer is not the list of agent sandboxes: {failure}") from failure

    def _load(self):
        empty = {"marked": [], "written": [], "unreadableSince": None, "outageWritten": False, "list": None}
        try:
            with open(self.state_path, encoding="utf-8") as state:
                return {**empty, **json.load(state)}
        except FileNotFoundError:
            return empty

    def _save(self, state):
        partial = f"{self.state_path}.partial"
        descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as written:
            json.dump(state, written)
        os.replace(partial, self.state_path)


def _command(run, command, *arguments):
    try:
        done = run([*shlex.split(command), *arguments], capture_output=True, text=True, timeout=COMMAND_SECONDS)
    except (OSError, subprocess.TimeoutExpired) as failure:
        return None, str(failure)
    if done.returncode != 0:
        return None, f"exit code {done.returncode}: {done.stderr.strip()[:200]}"
    return done.stdout, None


def _watcher(options, run):
    def read():
        answer, failure = _command(run, options.list)
        if failure:
            print(f"The list cannot be read with --list: {failure}", file=sys.stderr)
            raise ListUnreadable(failure)
        return answer

    def append(line):
        with open(os.path.expanduser(options.inbox), "a", encoding="utf-8") as inbox:
            inbox.write(line + "\n")

    def sender(command):
        def send(line):
            _, failure = _command(run, command, line)
            if failure:
                raise SendFailed(failure)

        return command, send

    senders = [sender(command) for command in options.send or DEFAULT_SENDS]
    return Watcher(read, append, senders, os.path.expanduser(options.state), lambda: datetime.now(timezone.utc))


def main(argv, run=subprocess.run):
    parser = argparse.ArgumentParser(description="Writes each new notice of a marked agent sandbox to the owner.")
    parser.add_argument("--list", required=True, help="command that prints the list of agent sandboxes as JSON")
    parser.add_argument("--inbox", required=True, help="file that gets one line for each entry")
    parser.add_argument("--state", required=True, help="file that keeps the last list, readable by its user only")
    parser.add_argument("--send", action="append", help="command that takes the line as its last argument")
    parser.add_argument("--every", type=int, help="seconds between two reads; with no value, one read")
    options = parser.parse_args(argv)
    watcher = _watcher(options, run)
    while True:
        try:
            failed = watcher.check()
        except InboxFailed as failure:
            print(failure, file=sys.stderr)
            return 1
        for one in failed:
            print(f"The entry is in the inbox file, but this send failed: {one}", file=sys.stderr)
        if not options.every:
            return 1 if failed else 0
        time.sleep(options.every)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
