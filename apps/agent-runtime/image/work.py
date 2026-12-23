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
CUT_OFF = "The relay stopped before it saw Claude Code start. Read terminal main before another call."
KEPT = ("number", "state", "base", "said", "started")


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
        self.started = set()
        self.lock = threading.Lock()
        self.last = folder + ".last"
        self.record = folder + ".json"
        self.load()

    def path(self, name):
        return os.path.join(self.folder, name)

    def load(self):
        if os.path.exists(self.record):
            with open(self.record, encoding="utf-8") as file:
                kept = json.load(file)
            self.__dict__.update(kept, started=set(kept["started"]))

    def save(self):
        kept = {name: getattr(self, name) for name in KEPT}
        with open(self.record + ".new", "w", encoding="utf-8") as file:
            json.dump({**kept, "started": sorted(self.started)}, file)
        os.replace(self.record + ".new", self.record)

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
                raise Busy("A later ticket replaced ticket %d in the relay. It takes no ticket twice: drop this request." % number)
            self.claude.ensure_waiting()
            return self.begin(number, ticket, archive)

    def begin(self, number, ticket, archive):
        before = {name: getattr(self, name) for name in KEPT if name != "started"}
        base = self.place(ticket, archive)
        self.number, self.base, self.state = number, base, "notStarted"
        self.said = {"state": "notStarted", "error": CUT_OFF}
        self.save()
        names = {"ticket": self.path("ticket.md"), "source": self.path("source"), "marker": self.path("done")}
        try:
            self.claude.say(SENTENCE.format(**names))
        except claude_input.NotWaiting:
            self.take_back()
            self.__dict__.update(before)
            self.save()
            raise
        except claude_input.NotStarted as failed:
            sys.stderr.write("%s\n" % failed)
            self.said = {"state": "notStarted", "error": str(failed)}
        else:
            self.state, self.said = "working", {"state": "working"}
            self.started.add(number)
        if before["number"] not in (None, number):
            self.started.add(before["number"])
        self.save()
        remove(self.last)
        return self.said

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
            self.save()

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
