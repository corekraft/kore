import base64
import gzip
import io
import json
import os
import shutil
import stat
import subprocess
import sys
import tarfile
import threading
import zlib

import claude_input

SENTENCE = (
    "Read the file {ticket} and do the work that it describes in the folder {source}. Do not push. "
    "When the work is complete, create the empty file {marker}."
)
GIT_SECONDS = 120
CHANGE_LIMIT = 200
FILE_LIMIT = 1024 * 1024
TOTAL_LIMIT = 5 * 1024 * 1024
ANSWER_LIMIT = 8 * 1024 * 1024
SUBMODULE = "160000"


class Busy(Exception):
    pass


class BadSource(Exception):
    pass


class Work:
    def __init__(self, folder, claude=claude_input):
        self.folder = folder
        self.claude = claude
        self.number = None
        self.state = None
        self.base = None
        self.said = None
        self.result = None
        self.waiting = False
        self.waits = 0
        self.started = set()
        self.lock = threading.Lock()
        self.last = folder + ".last"

    def path(self, name):
        return os.path.join(self.folder, name)

    def start(self, number, ticket, archive):
        with self.lock:
            self.see_a_start()
            if self.state == "working":
                ended = os.path.lexists(self.path("done"))
                if number == self.number:
                    return {"state": "ended" if ended else "working"}
                if not ended:
                    raise Busy("The work of ticket %d is open. Read it with GET /work/%d until it ends." % (self.number, self.number))
            if number in self.started:
                raise Busy("The relay started the work of ticket %d before and holds it no more. It starts no ticket twice: drop this request." % number)
            self.claude.ensure_waiting()
            base = self.place(ticket, archive)
            names = {"ticket": self.path("ticket.md"), "source": self.path("source"), "marker": self.path("done")}
            try:
                self.claude.say(SENTENCE.format(**names))
            except claude_input.NotWaiting:
                self.take_back()
                raise
            except claude_input.NotStarted as failed:
                sys.stderr.write("%s\n" % failed)
                state, said = "notStarted", {"state": "notStarted", "error": str(failed)}
            else:
                state, said = "working", {"state": "working"}
                self.started.add(number)
            self.number, self.base, self.state, self.said = number, base, state, said
            self.result, self.waiting = None, False
            remove(self.last)
            return said

    def read(self, number):
        with self.lock:
            if number != self.number:
                return None
            self.see_a_start()
            if self.state == "notStarted":
                return self.said
            if self.result is None and os.path.lexists(self.path("done")):
                self.result = result(self.path("source"), self.base, self.path("changes.index"))
            if self.result is not None:
                return self.result
            waiting = not self.claude.is_working()
            self.waits += waiting and not self.waiting
            self.waiting = waiting
            return {"state": "waiting", "wait": self.waits} if waiting else {"state": "working"}

    def see_a_start(self):
        if self.state != "notStarted":
            return
        source = self.path("source")
        if (
            os.path.lexists(self.path("done"))
            or git(source, "rev-parse", "HEAD").strip() != self.base
            or git(source, "status", "--porcelain")
        ):
            self.state = "working"
            self.started.add(self.number)

    def take_back(self):
        remove(self.folder)
        if os.path.lexists(self.last):
            os.rename(self.last, self.folder)

    def place(self, ticket, archive):
        staging = self.folder + ".new"
        remove(staging)
        source = os.path.join(staging, "source")
        os.makedirs(source)
        unpack(archive, source)
        with open(os.path.join(staging, "ticket.md"), "w", encoding="utf-8") as file:
            file.write(ticket)
        git(source, "init", "--quiet")
        git(source, "config", "user.name", "agent")
        git(source, "config", "user.email", "agent@sandbox.invalid")
        git(source, "add", "--all", "--force")
        if not git(source, "ls-files"):
            raise BadSource("The source holds no file below its top folder. Send the archive as GitHub gives it.")
        git(source, "commit", "--quiet", "--message", "base")
        base = git(source, "rev-parse", "HEAD").strip()
        remove(self.last)
        if os.path.lexists(self.folder):
            os.rename(self.folder, self.last)
        os.rename(staging, self.folder)
        return base


def unpack(archive, target):
    def below_the_top_folder(member, destination):
        name = member.name.partition("/")[2]
        return tarfile.data_filter(member.replace(name=name, deep=False), destination) if name else None

    try:
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
            tar.extractall(target, filter=below_the_top_folder)
    except (tarfile.TarError, gzip.BadGzipFile, zlib.error, EOFError) as broken:
        raise BadSource("The source is not a whole gzip tar that stays in its folder: %s. Send the archive again." % broken) from None


def remove(folder):
    def write_and_try_again(function, path, failure):
        if not isinstance(failure, PermissionError) or function not in (os.unlink, os.rmdir):
            raise failure
        os.chmod(os.path.dirname(path), stat.S_IRWXU)
        function(path)

    if os.path.lexists(folder):
        shutil.rmtree(folder, onexc=write_and_try_again)


def result(source, base, index):
    environment = {**os.environ, "GIT_INDEX_FILE": index}
    git(source, "read-tree", base, env=environment)
    git(source, "add", "--all", env=environment)
    fields = git(source, "diff-index", "--cached", "--raw", "--no-renames", "--no-abbrev", "-z", base, env=environment, text=False).split(b"\0")
    entries = list(zip(fields[::2], fields[1::2]))
    if len(entries) > CHANGE_LIMIT:
        return {"state": "tooLarge"}
    changes, total = [], 0
    for facts, name in entries:
        _, mode, _, blob, status = facts.decode().split()
        try:
            change = {"path": name.decode()}
        except UnicodeDecodeError:
            return {"state": "unreadable"}
        if status == "D":
            changes.append({**change, "deleted": True})
            continue
        size = 0 if mode == SUBMODULE else int(git(source, "cat-file", "-s", blob))
        total += size
        if size > FILE_LIMIT or total > TOTAL_LIMIT:
            return {"state": "tooLarge"}
        content = git(source, "cat-file", "blob", blob, text=False) if size else b""
        changes.append({**change, "mode": mode, "content": base64.b64encode(content).decode()})
    answer = {"state": "ended", "changes": changes}
    return answer if len(json.dumps(answer)) <= ANSWER_LIMIT else {"state": "tooLarge"}


def git(folder, *arguments, env=None, text=True):
    done = subprocess.run(
        ["git", "-C", folder, *arguments],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        env=env,
        timeout=GIT_SECONDS,
    )
    if done.returncode:
        cause = done.stderr.decode(errors="replace").strip()[-300:]
        raise OSError("git %s exited %d: %s" % (arguments[0], done.returncode, cause))
    return done.stdout.decode(errors="replace") if text else done.stdout
