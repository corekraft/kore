import argparse
import json
import os
import re
import shlex
import subprocess
import sys
import time
from datetime import datetime, timezone

COMMAND_SECONDS = 60
LINE_LIMIT = 500
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}")
DEFAULT_SENDS = ["hc send owner-main", "hc send owner-relay"]


class ListUnreadable(Exception):
    pass


class SendFailed(Exception):
    pass


class InboxFailed(Exception):
    pass


class StateDamaged(Exception):
    pass


class StateFailed(Exception):
    def __init__(self, action, failure):
        super().__init__(
            f"The file of --state cannot be {action}: {failure}. "
            "Give --state a file that this user can read and write, in a directory that exists, then run this again."
        )


class Watcher:
    def __init__(self, read, append, senders, state_path, clock):
        self.read = read
        self.append = append
        self.senders = senders
        self.state_path = state_path
        self.clock = clock

    def check(self):
        state = self._load()
        self._save(state)
        now = self.clock()
        failed = self._send_again(state)
        try:
            listed = self._parse(self.read())
        except ListUnreadable as failure:
            cause = f"The list cannot be read: {failure}. Check the command of --list."
            return [cause, *failed]
        for notice in listed["notices"]:
            if notice["id"] not in state["written"]:
                written = lambda: state["written"].append(notice["id"])
                failed += self._write(state, now, notice["sandboxId"], notice["message"], written)
        state["list"] = listed
        self._save(state)
        return failed

    def _write(self, state, now, name, message, written):
        if not NAME.fullmatch(name):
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
        entry = [line, []]
        written()
        state["unsent"].append(entry)
        self._save(state)
        return self._send(state, entry)

    def _send_again(self, state):
        failed = []
        for entry in list(state["unsent"]):
            failed += self._send(state, entry)
        return failed

    def _send(self, state, entry):
        line, got = entry
        failed = []
        for sender, send in self.senders:
            if sender in got:
                continue
            try:
                send(line)
            except SendFailed as failure:
                failed.append(f"{sender}: {failure}. Check that --send names a session that runs.")
            else:
                got.append(sender)
                self._save(state)
        if all(sender in got for sender, _ in self.senders):
            state["unsent"].remove(entry)
            self._save(state)
        return failed

    def _parse(self, text):
        try:
            listed = json.loads(text)
            return {
                "notices": [
                    {"id": str(one["id"]), "sandboxId": str(one["sandboxId"]), "message": str(one["message"])}
                    for one in listed["notices"]
                ],
            }
        except (ValueError, KeyError, TypeError, AttributeError) as failure:
            raise ListUnreadable(f"the answer is not the list of agent sandboxes: {failure}") from failure

    def _load(self):
        empty = {"written": [], "unsent": [], "list": None}
        try:
            with open(self.state_path, encoding="utf-8") as state:
                return {**empty, **json.load(state)}
        except FileNotFoundError:
            return empty
        except OSError as failure:
            raise StateFailed("read", failure) from failure
        except (ValueError, TypeError) as failure:
            raise StateDamaged(
                f"The state file {self.state_path} is not valid: {failure}. "
                "Move it aside, then run this again; the script then writes each notice again."
            ) from failure

    def _save(self, state):
        partial = f"{self.state_path}.partial"
        try:
            descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(descriptor, "w", encoding="utf-8") as written:
                json.dump(state, written)
            os.replace(partial, self.state_path)
        except OSError as failure:
            raise StateFailed("written", failure) from failure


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
        except (InboxFailed, StateDamaged, StateFailed) as failure:
            print(failure, file=sys.stderr)
            return 1
        for one in failed:
            print(one, file=sys.stderr)
        if not options.every:
            return 1 if failed else 0
        time.sleep(options.every)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
