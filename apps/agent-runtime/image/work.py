import base64
import errno
import io
import json
import os
import shutil
import stat
import subprocess
import sys
import threading
import zipfile
import zlib

import claude_input

SENTENCE = (
    "Read the file {ticket} and do the work that it describes in the folder {source}. "
    "Do not push, make no branch and make no commit. "
    "When the work is complete, create the empty file {marker}."
)
GIT_SECONDS = 120
CHANGE_LIMIT = 200
FILE_LIMIT = 1024 * 1024
TOTAL_LIMIT = 5 * 1024 * 1024
SOURCE_FILES = 1200
SOURCE_FILE_LIMIT = 2 * 1024 * 1024
SOURCE_TOTAL_LIMIT = 12 * 1024 * 1024
CHUNK = 64 * 1024
ANSWER_LIMIT = 8 * 1024 * 1024
SUBMODULE = "160000"
CUT_OFF = "The relay stopped before it saw Claude Code start. Read terminal main before another call."
KINDS = {
    "number": (int,),
    "state": (str,),
    "base": (str,),
    "said": (dict,),
    "started": (list,),
    "result": (dict, type(None)),
    "waiting": (bool,),
    "waits": (int,),
    "closed": (bool,),
}
KEPT = tuple(KINDS)
RECORD = "state.json"
RECORD_LIMIT = 2 * ANSWER_LIMIT
MEMBER_ERRORS = (errno.ENAMETOOLONG, errno.ENOTDIR, errno.EISDIR, errno.EEXIST, errno.ELOOP)
REFUSED = "The relay refuses a member of the source: %s. Remove or change it in the repository, then send the new source. The same source fails again."
BASE_FAILED = "git cannot make the base commit: %s. For a file of the source, change it in the repository and send the new source, because the same source fails again. For another cause, remove it, then call again."
UNREADABLE = "The relay cannot read the record of the ticket: %s. Remove that cause, or move ~/ticket and any ~/ticket.last away to drop the ticket, then call again."


class Busy(Exception):
    def __init__(self, message, code):
        super().__init__(message)
        self.code = code


class BadSource(Exception):
    pass


class BaseFailed(Exception):
    pass


class Replaced(Exception):
    pass


class Damaged(Exception):
    pass


class MemberRefused(Exception):
    pass


class Counts:
    def __init__(self):
        self.files = 0
        self.total = 0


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
        self.closed = False
        self.started = set()
        self.lock = threading.Lock()
        self.last = folder + ".last"
        self.staging = folder + ".new"
        self.load()

    def path(self, name):
        return os.path.join(self.folder, name)

    def load(self):
        try:
            self.restore()
            if os.path.lexists(self.folder):
                self.__dict__.update(read_record(self.path(RECORD)))
            self.damage = None
        except (OSError, ValueError, TypeError, RecursionError, MemoryError) as broken:
            self.damage = UNREADABLE % (str(broken) or type(broken).__name__)

    def require_a_record(self):
        if self.damage:
            self.load()
        if self.damage:
            raise Damaged(self.damage)

    def save(self, folder=None):
        record = os.path.join(folder or self.folder, RECORD)
        kept = {name: getattr(self, name) for name in KEPT}
        with open(record + ".new", "w", encoding="utf-8") as file:
            json.dump({**kept, "started": sorted(self.started)}, file)
        os.replace(record + ".new", record)

    def keep(self, **changes):
        before = {name: getattr(self, name) for name in changes}
        self.__dict__.update(changes)
        try:
            self.save()
        except OSError:
            self.__dict__.update(before)
            raise

    def start(self, number, ticket, archive):
        with self.lock:
            self.require_a_record()
            self.see_a_start()
            if self.state == "working":
                ended = os.path.lexists(self.path("done"))
                if number == self.number:
                    return {"state": "ended" if ended else "working"}
                if not ended and not self.closed:
                    raise Busy("The work of run number %d is open. Read it with GET /work/%d until it ends." % (self.number, self.number), "RUN_OPEN")
            if number in self.started:
                raise Busy("A later ticket replaced run number %d in the relay. It takes no run number twice: drop this request." % number, "RUN_REPLACED")
            highest = max(self.started | {self.number or 0})
            if number < highest:
                raise Busy(taken_before(number, highest), "RUN_TAKEN")
            self.claude.ensure_waiting()
            return self.begin(number, ticket, archive)

    def begin(self, number, ticket, archive):
        before = {name: getattr(self, name) for name in KEPT}
        base = self.prepare(ticket, archive)
        self.number, self.base, self.state = number, base, "notStarted"
        self.result, self.waiting, self.closed = None, False, False
        self.said = {"state": "notStarted", "error": CUT_OFF}
        if before["number"] not in (None, number):
            self.started = self.started | {before["number"]}
        try:
            self.save(self.staging)
            self.put_in_place()
        except OSError:
            self.__dict__.update(before)
            self.restore()
            raise
        names = {"ticket": self.path("ticket.md"), "source": self.path("source"), "marker": self.path("done")}
        try:
            self.claude.say(SENTENCE.format(**names))
        except claude_input.NotWaiting:
            self.take_back()
            self.__dict__.update(before)
            raise
        except claude_input.NotStarted as failed:
            sys.stderr.write("%s\n" % failed)
            self.said = {"state": "notStarted", "error": str(failed)}
        else:
            self.state, self.said = "working", {"state": "working"}
            self.started.add(number)
        after_the_effect(self.save)
        after_the_effect(remove, self.last)
        return self.said

    def read(self, number):
        with self.lock:
            self.require_a_record()
            if number != self.number:
                if number in self.started:
                    raise Replaced("A later ticket replaced run number %d, and the relay holds its result no more. Drop this request." % number)
                highest = max(self.started | {self.number or 0})
                if number < highest:
                    raise Replaced(taken_before(number, highest))
                return None
            self.see_a_start()
            if self.state == "notStarted":
                return self.said
            if self.result is None and os.path.lexists(self.path("done")):
                self.keep(result=result(self.path("source"), self.base, self.path("changes.index")))
            if self.result is not None:
                return self.result
            waiting = not self.claude.is_working()
            if waiting != self.waiting:
                self.keep(waiting=waiting, waits=self.waits + waiting)
            return {"state": "waiting", "wait": self.waits} if waiting else {"state": "working"}

    def close(self, number):
        with self.lock:
            self.require_a_record()
            if number != self.number or self.state != "working":
                raise Replaced("The relay holds no open run of number %d, so it closes none. Send the number of the run that the work answer names." % number)
            self.keep(closed=True)
            return {"state": "closed"}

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
            after_the_effect(self.save)

    def put_in_place(self):
        remove(self.last)
        if os.path.lexists(self.folder):
            os.rename(self.folder, self.last)
        os.rename(self.staging, self.folder)

    def take_back(self):
        remove(self.staging)
        os.rename(self.folder, self.staging)
        self.restore()
        after_the_effect(remove, self.staging)

    def restore(self):
        if not os.path.lexists(self.folder) and os.path.lexists(self.last):
            os.rename(self.last, self.folder)

    def prepare(self, ticket, archive):
        remove(self.staging)
        source = os.path.join(self.staging, "source")
        os.makedirs(source)
        unpack(archive, source)
        with open(os.path.join(self.staging, "ticket.md"), "w", encoding="utf-8") as file:
            file.write(ticket)
        try:
            return base_commit(source)
        except (OSError, subprocess.TimeoutExpired) as failed:
            raise BaseFailed(BASE_FAILED % failed) from None


def base_commit(source):
    git(source, "init", "--quiet")
    git(source, "config", "user.name", "agent")
    git(source, "config", "user.email", "agent@sandbox.invalid")
    git(source, "add", "--all", "--force")
    if not git(source, "ls-files"):
        raise BadSource("The source holds no file below its top folder. Send an archive with one top folder that holds the files, as GitHub gives it. The same source fails again.")
    git(source, "commit", "--quiet", "--message", "base")
    return git(source, "rev-parse", "HEAD").strip()


def read_record(path):
    if not os.path.isfile(path):
        raise ValueError("%s is no plain file" % path)
    size = os.path.getsize(path)
    if size > RECORD_LIMIT:
        raise ValueError("%s holds %d bytes, over the limit of %d" % (path, size, RECORD_LIMIT))
    with open(path, encoding="utf-8") as file:
        kept = json.load(file)
    if isinstance(kept, dict):
        kept.setdefault("closed", False)
    for name, kinds in KINDS.items():
        if name not in kept:
            raise ValueError("it has no value %r" % name)
        if type(kept[name]) not in kinds:
            raise ValueError("its value %r has the wrong type" % name)
    if kept["state"] not in ("working", "notStarted"):
        raise ValueError("its value 'state' is not known")
    if any(type(number) is not int for number in kept["started"]):
        raise ValueError("its value 'started' has the wrong type")
    return {**{name: kept[name] for name in KEPT}, "started": set(kept["started"])}


def unpack(archive, target):
    names, counts = set(), Counts()
    try:
        with zipfile.ZipFile(io.BytesIO(archive)) as zipped:
            for member in zipped.infolist():
                name = below_the_top_folder(member)
                if not name:
                    continue
                if name.lower() in names:
                    raise MemberRefused("%r comes two times, or only its letter case differs from a name before it. Give each name once, in one letter case." % member.filename)
                names.add(name.lower())
                path = os.path.join(target, name)
                if member.is_dir():
                    os.makedirs(path, exist_ok=True)
                else:
                    copy_file(zipped, member, path, counts)
    except MemberRefused as refused:
        raise BadSource(REFUSED % refused) from None
    except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError) as broken:
        raise BadSource("The source is not a whole zip: %s. Send the archive again." % broken) from None
    except OSError as failed:
        if failed.errno not in MEMBER_ERRORS:
            raise
        member = os.path.relpath(failed.filename, target)
        raise BadSource(REFUSED % ("%r: %s" % (member, failed.strerror))) from None


def below_the_top_folder(member):
    name = member.filename.removesuffix("/")
    kind = stat.S_IFMT(member.external_attr >> 16)
    if kind not in (0, stat.S_IFDIR if member.is_dir() else stat.S_IFREG):
        raise MemberRefused("%r is no plain file and no folder" % member.filename)
    parts = name.split("/")
    if any(part in ("", ".", "..") or part.lower() == ".git" or not all(" " <= letter <= "~" for letter in part) for part in parts):
        raise MemberRefused("%r is not a plain name: use printable ASCII and a path below the top folder, with no part that is empty, ., .. or .git" % member.filename)
    return "/".join(parts[1:])


def copy_file(zipped, member, path, counts):
    counts.files += 1
    if counts.files > SOURCE_FILES:
        raise MemberRefused("it holds more than %d files" % SOURCE_FILES)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    size = 0
    with zipped.open(member) as source, open(path, "wb") as sink:
        for chunk in iter(lambda: source.read(CHUNK), b""):
            size += len(chunk)
            counts.total += len(chunk)
            if size > SOURCE_FILE_LIMIT:
                raise MemberRefused("%r is over the limit of %d MiB" % (member.filename, SOURCE_FILE_LIMIT >> 20))
            if counts.total > SOURCE_TOTAL_LIMIT:
                raise MemberRefused("its files are over the limit of %d MiB in total" % (SOURCE_TOTAL_LIMIT >> 20))
            sink.write(chunk)
    os.chmod(path, 0o755 if (member.external_attr >> 16) & 0o111 else 0o644)


def taken_before(number, highest):
    return (
        "The relay takes run number %d no more: run number %d came before it. Give this work to a new agent sandbox, "
        "which takes any run number. Send the next ticket to this sandbox with a run number above %d." % (number, highest, highest)
    )


def after_the_effect(step, *arguments):
    try:
        step(*arguments)
    except OSError as failed:
        sys.stderr.write("The relay did the work of the call, but a later step failed: %s\n" % failed)


def remove(folder):
    if not os.path.lexists(folder):
        return
    if not os.path.islink(folder):
        os.chmod(folder, stat.S_IRWXU)
        for _, folders, _, held in os.fwalk(folder):
            for name in folders:
                if not stat.S_ISLNK(os.stat(name, dir_fd=held, follow_symlinks=False).st_mode):
                    os.chmod(name, stat.S_IRWXU, dir_fd=held)
    shutil.rmtree(folder)


def result(source, base, index):
    if os.path.lexists(index + ".lock"):
        os.remove(index + ".lock")
    environment = {**os.environ, "GIT_INDEX_FILE": index}
    git(source, "read-tree", base, env=environment)
    git(source, "add", "--all", env=environment)
    fields = git(source, "diff-index", "--cached", "--raw", "--no-renames", "--no-abbrev", "-z", base, env=environment, text=False).split(b"\0")
    entries = list(zip(fields[::2], fields[1::2]))
    if len(entries) > CHANGE_LIMIT:
        return too_large("The result changes %d files, over the limit of %d." % (len(entries), CHANGE_LIMIT))
    changes, total = [], 0
    for facts, name in entries:
        _, mode, _, blob, status = facts.decode().split()
        try:
            change = {"path": name.decode()}
        except UnicodeDecodeError:
            written = name.decode(errors="backslashreplace")
            return {"state": "unreadable", "error": "The file name %s is not UTF-8. Rename the file in the repository if it holds it, then give a new ticket. Else give a new ticket that makes a UTF-8 name." % written}
        if status == "D":
            changes.append({**change, "deleted": True})
            continue
        size = 0 if mode == SUBMODULE else int(git(source, "cat-file", "-s", blob))
        total += size
        if size > FILE_LIMIT:
            return too_large("The file %r is over the limit of %d MiB." % (change["path"], FILE_LIMIT >> 20), "Give a new ticket that makes no file over the limit.")
        if total > TOTAL_LIMIT:
            return too_large("The changed files are over the limit of %d MiB in total." % (TOTAL_LIMIT >> 20))
        content = git(source, "cat-file", "blob", blob, text=False) if size else b""
        changes.append({**change, "mode": mode, "content": base64.b64encode(content).decode()})
    answer = {"state": "ended", "changes": changes}
    if len(json.dumps(answer)) > ANSWER_LIMIT:
        return too_large("The answer is over the limit of %d MiB." % (ANSWER_LIMIT >> 20))
    return answer


def too_large(why, then="Split the ticket into smaller tickets."):
    return {"state": "tooLarge", "error": "%s %s" % (why, then)}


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
