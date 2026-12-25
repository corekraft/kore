import json
import os
import re
import subprocess

TERMINAL = "main"
AT_INPUT = ("idle", "done", "error")
STARTED = ("working", "blocked")
BLOCKED_EXIT = 9
HC_SECONDS = 30
SEND_SECONDS = 90
BOX_RULE = re.compile(r"─{20,}")
EMPTY_LINE = "❯"
MODE_FOOTER = re.compile(
    r"\s*(\? for shortcuts|(⏵⏵|⏸) (auto mode|manual mode|accept edits|plan mode|bypass permissions) on"
    r"( \(shift\+tab to cycle\))?)( · (\? for shortcuts|← for agents))*(\s{3}.*)?"
)


class NotWaiting(Exception):
    pass


class NotStarted(Exception):
    def __init__(self, cause):
        super().__init__("%s. The sentence can be in the input line: read terminal main before another call." % cause)


class HcFailed(Exception):
    pass


def work_folder():
    return os.path.realpath(os.path.expanduser("~/work"))


def ensure_waiting(run=subprocess.run):
    try:
        found = terminal(run)
        refuse_unless_waiting(found, run)
    except HcFailed as failed:
        raise NotWaiting("%s. Run hc server status in the sandbox, open terminal main, then call again." % failed) from None
    return found


def is_working(run=subprocess.run):
    status = terminal(run).get("status") or {}
    return status.get("app") == "claude-code" and status.get("state") == "working"


def say(sentence, run=subprocess.run):
    before = ensure_waiting(run)
    try:
        sent = hc(run, SEND_SECONDS, "send", "--json", TERMINAL, sentence, shown=2)
        if not said_started(sent) and not began_after(terminal(run), before):
            raise NotStarted("Claude Code did not start")
    except HcFailed as failed:
        raise NotStarted(failed) from None


def hc(run, seconds, *arguments, shown=None):
    command = " ".join(["hc", *arguments[:shown]])
    try:
        done = run(["hc", *arguments], stdin=subprocess.DEVNULL, capture_output=True, encoding="utf-8", errors="replace", timeout=seconds)
    except subprocess.TimeoutExpired:
        raise HcFailed("%s did not answer in %d seconds" % (command, seconds)) from None
    except OSError as failed:
        raise HcFailed("%s did not start: %s" % (command, failed)) from None
    if done.returncode == BLOCKED_EXIT and arguments[0] == "send":
        raise NotWaiting("A dialog opened in terminal main. The owner answers it, then call again.")
    if done.returncode:
        raise HcFailed("%s exited %d: %s" % (command, done.returncode, done.stderr.strip()[-300:]))
    return done.stdout


def terminal(run):
    answer = hc(run, HC_SECONDS, "get", TERMINAL, "--json")
    try:
        found = json.loads(answer)
    except (ValueError, RecursionError):
        found = None
    if not isinstance(found, dict):
        raise HcFailed("hc get %s --json answered no JSON object" % TERMINAL)
    if not all(isinstance(found.get(part) or {}, dict) for part in ("status", "foreground")) or type(found.get("turn") or 0) is not int:
        raise HcFailed("hc get %s --json answered a status, a foreground program or a turn of an unknown kind" % TERMINAL)
    return found


def refuse_unless_waiting(found, run):
    status = found.get("status") or {}
    if (status.get("app"), status.get("state")) == ("claude-code", "working"):
        raise NotWaiting("Claude Code is working in terminal main. Wait until its turn ends, then call again.")
    if status.get("app") != "claude-code" or status.get("state") not in AT_INPUT:
        raise NotWaiting(
            "No Claude Code waits for input in terminal main. The owner signs in to Claude Code there, answers "
            "each dialog and leaves it open. Then call again."
        )
    if (found.get("foreground") or {}).get("cwd") != work_folder():
        raise NotWaiting(
            "Claude Code in terminal main did not start in the folder ~/work. The owner ends it, types cd ~/work and "
            "claude, and leaves it open. Then call again."
        )
    if not shows_an_empty_input_line(hc(run, HC_SECONDS, "read", TERMINAL, "--lines", "0")):
        raise NotWaiting(
            "The screen of terminal main does not show an empty input line. The owner closes each menu and "
            "clears the line. Then call again."
        )


def shows_an_empty_input_line(text):
    lines = [line.rstrip() for line in text.rstrip().split("\n")][-4:]
    if len(lines) < 4:
        return False
    top, line, bottom, footer = lines
    return bool(BOX_RULE.fullmatch(top) and line == EMPTY_LINE and BOX_RULE.fullmatch(bottom) and MODE_FOOTER.fullmatch(footer))


def said_started(answer):
    try:
        return json.loads(answer)["started"] is True
    except (ValueError, KeyError, TypeError, RecursionError):
        return False


def began_after(found, before):
    status = found.get("status") or {}
    return status.get("app") == "claude-code" and (status.get("state") in STARTED or (found.get("turn") or 0) > (before.get("turn") or 0))
