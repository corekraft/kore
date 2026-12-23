import json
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


def say(sentence, run=subprocess.run):
    before = terminal(run)
    refuse_unless_waiting(before, run)
    try:
        sent = hc(run, SEND_SECONDS, "send", "--json", TERMINAL, sentence)
    except subprocess.TimeoutExpired:
        return False
    if sent.returncode == BLOCKED_EXIT:
        raise NotWaiting("A dialog opened in terminal main. The owner answers it, then call again.")
    return sent.returncode == 0 and (said_started(sent.stdout) or began_after(terminal(run), before))


def hc(run, seconds, *arguments):
    return run(["hc", *arguments], stdin=subprocess.DEVNULL, capture_output=True, encoding="utf-8", errors="replace", timeout=seconds)


def terminal(run):
    try:
        got = hc(run, HC_SECONDS, "get", TERMINAL, "--json")
        found = json.loads(got.stdout) if got.returncode == 0 else {}
    except (subprocess.TimeoutExpired, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


def screen(run):
    try:
        read = hc(run, HC_SECONDS, "read", TERMINAL, "--lines", "0")
    except subprocess.TimeoutExpired:
        return ""
    return read.stdout if read.returncode == 0 else ""


def refuse_unless_waiting(found, run):
    status = found.get("status") or {}
    if status.get("app") != "claude-code" or status.get("state") not in AT_INPUT:
        raise NotWaiting(
            "No Claude Code waits for input in terminal main. The owner signs in to Claude Code there, answers "
            "each dialog and leaves it open. Then call again."
        )
    if not shows_an_empty_input_line(screen(run)):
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
    except (ValueError, KeyError, TypeError):
        return False


def began_after(found, before):
    status = found.get("status") or {}
    return status.get("app") == "claude-code" and (status.get("state") in STARTED or found.get("turn", 0) > before.get("turn", 0))
