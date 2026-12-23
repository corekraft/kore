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
STALE_LIMIT = timedelta(minutes=25)
COMMAND_SECONDS = 60
LINE_LIMIT = 500
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}")
ACT = "End the session in the account settings."
ASKS_TO_END = "session in the account settings"
DEFAULT_SENDS = ["hc send owner-main", "hc send owner-relay"]
DEFAULT_WATCHDOG_SENDS = ["hc send owner-relay"]


class ListUnreadable(Exception):
    pass


class SendFailed(Exception):
    pass


class InboxFailed(Exception):
    pass


class StateDamaged(Exception):
    pass


class StateUnwritable(Exception):
    pass


def _named(name):
    return name if NAME.fullmatch(name) else "with a name that is not valid"


def _flag(value):
    if not isinstance(value, bool):
        raise TypeError(f"{value!r} is not true or false")
    return value


def _stamp(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _stored(path):
    try:
        with open(path, encoding="utf-8") as stored:
            found = json.load(stored)
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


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
            return [cause, *failed, *self._unreadable(state, now)]
        state["unreadableSince"] = None
        state["outageWritten"] = False
        for notice in listed["notices"]:
            told = notice["id"]
            if told not in state["writtenIds"]:
                written = lambda: state["writtenIds"].append(told)
                failed += self._write(state, now, notice["sandboxId"], notice["message"], written)
        present = {one["id"] for one in listed["sandboxes"]}
        ended = {one["id"]: one["signedOut"] for one in listed["ended"]}
        asked = {one["sandboxId"] for one in listed["notices"] if ASKS_TO_END in one["message"]}
        for name in state["marked"]:
            failure_is_told = ended.get(name) is False and name in asked
            if name not in present and not ended.get(name) and not failure_is_told:
                message = f"the list no longer holds it and no sign-out is confirmed. {ACT}"
                if [name, message] not in state["written"]:
                    written = lambda: state["written"].append([name, message])
                    failed += self._write(state, now, name, message, written)
        state["marked"] = sorted(one["id"] for one in listed["sandboxes"] if one["signIn"])
        state["list"] = listed
        state["checkedAt"] = now.isoformat()
        self._save(state)
        return failed

    def _unreadable(self, state, now):
        since = state["unreadableSince"] or now.isoformat()
        state["unreadableSince"] = since
        failed = []
        if not state["outageWritten"] and now - datetime.fromisoformat(since) >= UNREADABLE_LIMIT:
            names = ", ".join(map(_named, state["marked"])) or "of each marked one"
            message = f"the sign-out is not confirmed, because the list cannot be read. {ACT}"
            written = lambda: state.update(outageWritten=True)
            failed = self._write(state, now, names, message, written, checked=True)
        state["checkedAt"] = now.isoformat()
        self._save(state)
        return failed

    def _write(self, state, now, name, message, written, checked=False):
        if not checked:
            name = _named(name)
        line = f"{_stamp(now)} agent sandbox {name}: {' '.join(message.split())}"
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
        failed = self._deliver(line, got, lambda: self._save(state))
        if self._all_got(got):
            state["unsent"].remove(entry)
            self._save(state)
        return failed

    def _all_got(self, got):
        return all(sender in got for sender, _ in self.senders)

    def _deliver(self, line, got, delivered):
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
                delivered()
        return failed

    def _parse(self, text):
        try:
            listed = json.loads(text)
            return {
                "sandboxes": [{"id": str(one["id"]), "signIn": _flag(one["signIn"])} for one in listed["sandboxes"]],
                "notices": [
                    {key: str(one[key]) for key in ("id", "sandboxId", "message")} for one in listed["notices"]
                ],
                "ended": [{"id": str(one["id"]), "signedOut": _flag(one["signedOut"])} for one in listed["ended"]],
            }
        except (ValueError, KeyError, TypeError, AttributeError) as failure:
            raise ListUnreadable(f"the answer is not the list of agent sandboxes: {failure}") from failure

    def watch(self):
        since = _stored(self.state_path).get("checkedAt")
        now = self.clock()
        if since and now - datetime.fromisoformat(since) < STALE_LIMIT:
            return []
        marker = f"{self.state_path}.stale"
        told = _stored(marker)
        outage = {"since": since, "got": []}
        if told.get("since", "") == since:
            outage = told
        last = f"has not read the list since {_stamp(datetime.fromisoformat(since))}" if since else (
            "has no record of a read of the list"
        )
        line = f"{_stamp(now)} the script of the notices {last}. Start it again; until then no notice reaches the owner."
        failed = self._deliver(line, outage["got"], lambda: self._store(marker, outage))
        self._store(marker, outage)
        return failed

    def _load(self):
        empty = {"marked": [], "written": [], "writtenIds": [], "unsent": [], "unreadableSince": None,
                 "outageWritten": False, "checkedAt": None, "list": None}
        try:
            with open(self.state_path, encoding="utf-8") as state:
                return {**empty, **json.load(state)}
        except FileNotFoundError:
            return empty
        except (ValueError, TypeError) as failure:
            raise StateDamaged(
                f"The state file {self.state_path} is not valid: {failure}. "
                "Move it aside, then run this again; the script then writes each notice again. "
                "Also end the session of each marked agent sandbox that the list no longer holds, "
                "because the script cannot report it."
            ) from failure

    def _save(self, state):
        self._store(self.state_path, state)

    def _store(self, path, content):
        partial = f"{path}.partial"
        try:
            descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(descriptor, "w", encoding="utf-8") as written:
                json.dump(content, written)
            os.replace(partial, path)
        except OSError as failure:
            raise StateUnwritable(
                f"Cannot write {path}: {failure.strerror}. Make its directory writable, then run this again."
            ) from failure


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

    defaults = DEFAULT_WATCHDOG_SENDS if options.watchdog else DEFAULT_SENDS
    senders = [sender(command) for command in options.send or defaults]
    return Watcher(read, append, senders, os.path.expanduser(options.state), lambda: datetime.now(timezone.utc))


def main(argv, run=subprocess.run):
    parser = argparse.ArgumentParser(description="Writes each new notice of a marked agent sandbox to the owner.")
    parser.add_argument("--list", help="command that prints the list of agent sandboxes as JSON")
    parser.add_argument("--inbox", help="file that gets one line for each entry")
    parser.add_argument("--state", required=True, help="file that keeps the last list, readable by its user only")
    parser.add_argument("--send", action="append", help="command that takes the line as its last argument")
    parser.add_argument("--every", type=int, help="seconds between two reads; with no value, one read")
    parser.add_argument("--watchdog", action="store_true", help="say so when the script stopped to read the list")
    options = parser.parse_args(argv)
    if not options.watchdog and not (options.list and options.inbox):
        parser.error("Give --list and --inbox, or give --watchdog.")
    commands = [("--list", options.list), *(("--send", command) for command in options.send or [])]
    for option, command in commands:
        try:
            shlex.split(command or "")
        except ValueError as failure:
            parser.error(f"The command of {option} cannot be split: {failure}. Close each quote, then run this again.")
    watcher = _watcher(options, run)
    while True:
        try:
            failed = watcher.watch() if options.watchdog else watcher.check()
        except (InboxFailed, StateDamaged, StateUnwritable) as failure:
            print(failure, file=sys.stderr)
            return 1
        for one in failed:
            print(one, file=sys.stderr)
        if not options.every:
            return 1 if failed else 0
        time.sleep(options.every)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
