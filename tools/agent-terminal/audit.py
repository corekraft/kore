import os
import sys

recording = None
WRITING_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND


def writes(mode, flags):
    mode_writes = isinstance(mode, str) and set(mode) & set("wax+")
    flags_write = isinstance(flags, int) and flags & WRITING_FLAGS
    return bool(mode_writes or flags_write)


def watch(event, arguments):
    if recording is None:
        return
    if event == "subprocess.Popen" or event.startswith("os.exec") or event == "os.system":
        recording.append(event)
    if event == "open" and writes(arguments[1], arguments[2]):
        recording.append("write " + str(arguments[0]))


sys.addaudithook(watch)


def during(action):
    global recording
    recording = []
    try:
        action()
    finally:
        seen, recording = recording, None
    return seen
