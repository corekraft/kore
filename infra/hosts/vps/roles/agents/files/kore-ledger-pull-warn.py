#!/usr/bin/env python3
import os
import subprocess
import sys
import time

STALE_SECONDS = 48 * 3600
WARN_GAP_SECONDS = 24 * 3600
USAGE = "usage: kore-ledger-pull-warn.py <note> <warned> <lead> <owner> <sender>"


def stop(reason):
    print("STOP: " + reason, file=sys.stderr)
    return 1


def read_time(path):
    try:
        with open(path) as handle:
            return int(handle.read())
    except (FileNotFoundError, ValueError):
        return None


def write_time(path, now):
    temp = path + ".tmp"
    with open(temp, "w") as handle:
        handle.write(f"{now}\n")
    os.replace(temp, path)


def message(sender, stamp, now):
    if stamp is None:
        return (
            f"From {sender}: no stage ledger pull is on record. The pull writes "
            f"its time after each whole copy, so check that the pull from the "
            f"second machine reaches {sender}."
        )
    hours = (now - stamp) // 3600
    return (
        f"From {sender}: the last stage ledger pull finished {hours} hours ago, "
        f"more than the 48 hours allowed. Check that the pull from the second "
        f"machine reaches {sender}."
    )


def send(terminal, text):
    try:
        done = subprocess.run(
            ["hc", "send", terminal, text],
            capture_output=True,
            text=True,
            timeout=60,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        print(f"hc send to {terminal} failed: {error}", file=sys.stderr)
        return False
    if done.returncode != 0:
        detail = done.stderr.strip() or f"exit {done.returncode}"
        print(f"hc send to {terminal} failed: {detail}", file=sys.stderr)
        return False
    return True


def main(argv):
    if len(argv) != 6:
        return stop(USAGE + ". Name the note, the state file, both recipients and the sender")
    note, warned, lead, owner, sender = argv[1:]
    now = int(time.time())
    last_warning = read_time(warned)
    if last_warning is not None and now - last_warning < WARN_GAP_SECONDS:
        return 0
    stamp = read_time(note)
    if stamp is not None and now - stamp <= STALE_SECONDS:
        return 0
    text = message(sender, stamp, now)
    for terminal in (lead, owner):
        if send(terminal, text):
            write_time(warned, now)
            return 0
    return stop(
        f"no warning reached {lead} or {owner}. Run `hc ls` to see whether a terminal with one of these names is live. "
        "If none is, start the session that owns the name. If one is, check that `hc send` works for this account, "
        "then the next hourly run tries again"
    )


if __name__ == "__main__":
    sys.exit(main(sys.argv))
