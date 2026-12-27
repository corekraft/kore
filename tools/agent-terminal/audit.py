"""Sees the events that Python audits, not what a C library does by itself."""

import os
import sys

recording = None
WRITING_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND
WRITING_EVENTS = frozenset(
    (
        "os.mkdir",
        "os.rename",
        "os.rmdir",
        "os.remove",
        "os.link",
        "os.symlink",
        "os.truncate",
        "shutil.copyfile",
        "shutil.copymode",
        "shutil.copystat",
        "shutil.copytree",
        "shutil.move",
        "shutil.rmtree",
        "shutil.chown",
        "shutil.make_archive",
    )
)
STARTING_EVENTS = frozenset(
    ("subprocess.Popen", "os.system", "os.exec", "os.posix_spawn", "os.fork", "os.forkpty")
)


def writes(mode, flags):
    mode_writes = isinstance(mode, str) and set(mode) & set("wax+")
    flags_write = isinstance(flags, int) and flags & WRITING_FLAGS
    return bool(mode_writes or flags_write)


def watch(event, arguments):
    if recording is None:
        return
    if event == "open":
        if writes(arguments[1], arguments[2]):
            recording.append("write " + str(arguments[0]))
    elif event in WRITING_EVENTS or event in STARTING_EVENTS:
        recording.append(event)


sys.addaudithook(watch)


def during(action):
    global recording
    recording = []
    try:
        action()
    finally:
        seen, recording = recording, None
    return seen
