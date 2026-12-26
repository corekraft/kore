#!/usr/bin/env python3
import hashlib
import os
import shutil
import signal
import subprocess
import sys
import threading
import time

PROD_RECIPIENTS = [
    "age1h6uwxh4zzme5z7zan66wzwhhevxn8uqa2mvuavsuswk50z8afpaq8m9ncx",
    "age1fj5rf7qrnp2l90fauyh3fqkj5kanezt5ap8d8vkrnwc677pd8gqsk40hcz",
]
USAGE = "usage: kore-ledger-stream.py [--age <age binary>] <ledger> <note> [age recipient ...]"
KILLED_BY_SIGPIPE = -signal.SIGPIPE


def stop(reason):
    print("STOP: " + reason, file=sys.stderr)
    sys.exit(1)


def take_age(arguments):
    if arguments[:1] == ["--age"]:
        if len(arguments) < 2:
            stop("--age has no path. Give the path of the age binary after --age, then rerun the stream")
        return arguments[1], arguments[2:]
    return "age", arguments


def check_age(age_binary):
    if shutil.which(age_binary) is None:
        where = f"at {age_binary}" if os.sep in age_binary else "on PATH"
        stop(
            f"no age binary {where}, so nothing was streamed and no pull time was recorded. "
            "Pass the path of the age binary with --age, or install age for this account, then rerun the stream"
        )


def open_ledger(path):
    try:
        return open(path, "rb")
    except OSError as error:
        stop(
            f"the ledger at {path} cannot be read ({error.strerror}), so nothing was streamed and no pull time was recorded. "
            "Check that the path is the stage ledger and that this account can read it, then rerun the stream"
        )


def stop_gzip(status):
    stop(f"gzip exited with status {status}, so the stream is incomplete and no pull time was recorded. Read the error above, correct the cause and run the stream again")


def gzip_at_fault(gz_status, age_status):
    if gz_status == 0:
        return False
    if gz_status == KILLED_BY_SIGPIPE and age_status != 0:
        return False
    return True


def stdout_discards():
    try:
        out = os.fstat(1)
    except OSError:
        return True
    null = os.stat(os.devnull)
    return (out.st_dev, out.st_ino) == (null.st_dev, null.st_ino)


def close_quietly(pipe):
    try:
        pipe.close()
    except BrokenPipeError:
        pass


def write_note(path):
    temp = path + ".tmp"
    with open(temp, "w") as note:
        note.write(f"{int(time.time())}\n")
    os.replace(temp, path)


def write_all(fd, data):
    view = memoryview(data)
    while view:
        view = view[os.write(fd, view):]


class Relay(threading.Thread):
    def __init__(self, source, fd):
        super().__init__(daemon=True)
        self.source = source
        self.fd = fd
        self.digest = hashlib.sha256()
        self.size = 0
        self.error = None

    def run(self):
        try:
            while chunk := self.source.read(1 << 16):
                write_all(self.fd, chunk)
                self.digest.update(chunk)
                self.size += len(chunk)
        except OSError as error:
            self.error = error
            self.source.close()


def main():
    age_binary, arguments = take_age(sys.argv[1:])
    if len(arguments) < 2:
        stop(USAGE + ". Name the ledger file and the note file, then rerun the stream")
    if sys.stdout is None or stdout_discards():
        stop("stdout is closed or is /dev/null, so nothing was streamed and no pull time was recorded. Redirect stdout to a new file, then rerun the stream")
    if sys.stdout.isatty():
        stop("stdout is a terminal; redirect it to a new file")
    check_age(age_binary)
    ledger_path, note_path = arguments[0], arguments[1]
    recipients = arguments[2:] or PROD_RECIPIENTS
    with open_ledger(ledger_path) as ledger:
        count = 0
        while chunk := ledger.read(1 << 20):
            count += chunk.count(b"\n")
        if count == 0:
            stop("the ledger has no whole line, so nothing was streamed; let the delivery loop write the ledger, then rerun the stream")
        ledger.seek(0)
        gz = subprocess.Popen(
            ["gzip", "-c"], stdin=subprocess.PIPE, stdout=subprocess.PIPE
        )
        flags = [part for one in recipients for part in ("-r", one)]
        age = subprocess.Popen([age_binary, *flags], stdin=gz.stdout, stdout=subprocess.PIPE)
        gz.stdout.close()
        relay = Relay(age.stdout, sys.stdout.fileno())
        relay.start()
        ledger_digest = hashlib.sha256()
        sent = 0
        broken = False
        try:
            while sent < count:
                line = ledger.readline()
                if not line.endswith(b"\n"):
                    break
                gz.stdin.write(line)
                ledger_digest.update(line)
                sent += 1
            gz.stdin.close()
        except BrokenPipeError:
            close_quietly(gz.stdin)
            broken = True
        gz_status = gz.wait()
        age_status = age.wait()
        relay.join()
        age.stdout.close()
        if relay.error is not None:
            stop(f"writing the stream to stdout failed: {relay.error}. The stream is incomplete, so no pull time was recorded. Give the stream a stdout that it can write to, then rerun the stream")
        if gzip_at_fault(gz_status, age_status):
            stop_gzip(gz_status)
        if broken:
            stop(
                f"age exited with status {age_status} before it read the whole ledger, so the stream is incomplete and no pull time was recorded. "
                "Read the error that age printed above, fix it, then rerun the stream"
            )
        if age_status != 0:
            stop(f"age exited with status {age_status}, so the stream is incomplete and no pull time was recorded. Read the error above, correct the cause and run the stream again")
        if sent != count:
            stop(f"the ledger changed: {sent} lines sent, {count} counted; the pull time was not recorded, so rerun the stream")
    write_note(note_path)
    print(f"lines {sent}", file=sys.stderr)
    print(f"sha256 {ledger_digest.hexdigest()}", file=sys.stderr)
    print(f"encrypted {relay.size} bytes sha256 {relay.digest.hexdigest()}", file=sys.stderr)


if __name__ == "__main__":
    main()
