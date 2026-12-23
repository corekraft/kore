import base64
import errno
import io
import json
import os
import subprocess
import tarfile
import tempfile
import threading
import unittest
from unittest import mock
import urllib.error
import urllib.request

import claude_input
import relay
import work

TICKET = "Fix the typo.\n$(touch /tmp/never)\n"


def archive(files, top="corekraft-kore-0123456"):
    stored = io.BytesIO()
    with tarfile.open(fileobj=stored, mode="w:gz") as tar:
        for name, content in files.items():
            member = tarfile.TarInfo(top + "/" + name)
            member.size = len(content)
            member.mode = 0o755 if name.endswith(".sh") else 0o644
            tar.addfile(member, io.BytesIO(content.encode()))
    return stored.getvalue()


SOURCE = archive({"README.md": "read me\n", ".gitignore": "*.log\n", "kept.log": "kept\n", "bin/run.sh": "true\n"})


class Claude:
    def __init__(self):
        self.waits = True
        self.starts = True
        self.said = []

    def ensure_waiting(self):
        if not self.waits:
            raise claude_input.NotWaiting("No Claude Code waits.")

    def say(self, sentence):
        self.ensure_waiting()
        self.said.append(sentence)
        if not self.starts:
            raise claude_input.NotStarted("Claude Code did not start")


class WorkTest(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.addCleanup(self.home.cleanup)
        self.folder = os.path.join(self.home.name, "ticket")
        self.claude = Claude()
        self.work = work.Work(self.folder, self.claude)

    def path(self, *parts):
        return os.path.join(self.folder, *parts)

    def read(self, *parts):
        with open(self.path(*parts)) as file:
            return file.read()

    def git(self, *arguments):
        return subprocess.run(["git", "-C", self.path("source"), *arguments], capture_output=True, text=True, check=True).stdout

    def end(self):
        open(self.path("done"), "w").close()

    def test_puts_the_source_below_its_top_folder_and_the_ticket_text_in_a_file(self):
        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual("read me\n", self.read("source", "README.md"))
        self.assertTrue(os.access(self.path("source", "bin", "run.sh"), os.X_OK))
        self.assertEqual(TICKET, self.read("ticket.md"))

    def test_types_one_fixed_sentence_that_names_the_files_and_holds_no_ticket_text(self):
        self.work.start(8519, TICKET, SOURCE)
        [sentence] = self.claude.said
        for name in ("ticket.md", "source", "done"):
            self.assertIn(self.path(name), sentence)
        self.assertNotIn("typo", sentence)
        self.assertNotIn("8519", sentence)
        self.assertNotIn("\n", sentence)

    def test_makes_one_base_commit_that_holds_each_file_of_the_source(self):
        self.work.start(8519, TICKET, SOURCE)
        self.assertEqual([".gitignore", "README.md", "bin/run.sh", "kept.log"], self.git("ls-files").split())
        self.assertEqual(self.work.base, self.git("rev-parse", "HEAD").strip())
        self.assertEqual("1", self.git("rev-list", "--count", "HEAD").strip())
        self.assertEqual("", self.git("status", "--porcelain"))

    def test_lets_the_agent_commit_in_the_source(self):
        self.work.start(8519, TICKET, SOURCE)
        self.git("commit", "--allow-empty", "-m", "work")

    def test_changes_nothing_when_claude_code_does_not_wait(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()
        self.claude.waits = False
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, "other", archive({"other": "x"}))
        self.assertEqual(TICKET, self.read("ticket.md"))
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))

    def test_says_that_the_work_did_not_start_and_tries_again_only_when_asked(self):
        self.claude.starts = False
        self.assertEqual({"state": "notStarted", "error": "Claude Code did not start. The sentence can be in the input line: read terminal main before another call."}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual(1, len(self.claude.said))
        self.claude.starts = True
        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual(2, len(self.claude.said))

    def test_starts_nothing_again_for_the_same_number(self):
        self.work.start(8519, TICKET, SOURCE)
        with open(self.path("source", "README.md"), "w") as file:
            file.write("changed by the agent\n")
        self.claude.waits = False
        self.assertEqual({"state": "working"}, self.work.start(8519, TICKET, SOURCE))
        self.end()
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))
        self.assertEqual("changed by the agent\n", self.read("source", "README.md"))
        self.assertEqual(1, len(self.claude.said))

    def test_refuses_another_number_while_one_is_open(self):
        self.work.start(8519, TICKET, SOURCE)
        with self.assertRaises(work.Busy) as refused:
            self.work.start(8520, "other", SOURCE)
        self.assertIn("8519", str(refused.exception))
        self.assertEqual(TICKET, self.read("ticket.md"))

    def test_replaces_the_source_and_the_marker_for_a_new_number_after_an_end(self):
        self.work.start(8519, TICKET, SOURCE)
        os.mkdir(self.path("source", "locked"))
        open(self.path("source", "locked", "file"), "w").close()
        os.chmod(self.path("source", "locked"), 0o500)
        self.end()
        self.assertEqual({"state": "working"}, self.work.start(8520, "next", archive({"new": "x"})))
        self.assertEqual(["new"], self.git("ls-files").split())
        self.assertFalse(os.path.exists(self.path("done")))

    def test_types_nothing_again_when_work_that_looked_not_started_did_start(self):
        for sign, state in ((self.end, "ended"), (lambda: open(self.path("source", "new"), "w").close(), "working")):
            with self.subTest(state=state):
                self.setUp()
                self.claude.starts = False
                self.work.start(8519, TICKET, SOURCE)
                sign()
                self.claude.starts = True
                self.assertEqual({"state": state}, self.work.start(8519, TICKET, SOURCE))
                self.assertEqual(1, len(self.claude.said))

    def test_sees_a_commit_of_the_agent_as_a_start(self):
        self.claude.starts = False
        self.work.start(8519, TICKET, SOURCE)
        self.git("commit", "--allow-empty", "--quiet", "-m", "work")
        with self.assertRaises(work.Busy):
            self.work.start(8520, "other", SOURCE)

    def test_keeps_the_last_ticket_when_a_dialog_opens_before_the_sentence(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()

        def opens(sentence):
            raise claude_input.NotWaiting("A dialog opened.")

        self.claude.say = opens
        with self.assertRaises(claude_input.NotWaiting):
            self.work.start(8520, "other", archive({"other": "x"}))
        self.assertEqual(TICKET, self.read("ticket.md"))
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))

    def restart(self):
        self.work = work.Work(self.folder, self.claude)

    def test_keeps_the_ticket_and_the_taken_numbers_over_a_restart(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()
        self.restart()
        self.assertEqual({"state": "ended"}, self.work.start(8519, TICKET, SOURCE))
        self.work.start(8520, "next", archive({"new": "x"}))
        self.end()
        self.restart()
        with self.assertRaises(work.Busy):
            self.work.start(8519, TICKET, SOURCE)
        self.assertEqual("next", self.read("ticket.md"))
        self.assertEqual(2, len(self.claude.said))

    def test_takes_a_sentence_that_a_restart_cut_off_as_not_started_until_a_start_shows(self):
        class Killed(BaseException):
            pass

        def killed(sentence):
            raise Killed()

        for shows, said in ((False, 1), (True, 0)):
            with self.subTest(shows=shows):
                self.setUp()
                self.claude.say = killed
                with self.assertRaises(Killed):
                    self.work.start(8519, TICKET, SOURCE)
                del self.claude.say
                if shows:
                    self.end()
                self.restart()
                self.assertEqual({"state": "ended" if shows else "working"}, self.work.start(8519, TICKET, SOURCE))
                self.assertEqual(said, len(self.claude.said))

    def test_takes_no_ticket_again_that_a_later_one_replaced_before_it_started(self):
        self.claude.starts = False
        self.work.start(8519, TICKET, SOURCE)
        self.claude.starts = True
        self.work.start(8520, "next", archive({"new": "x"}))
        self.end()
        with self.assertRaises(work.Busy) as refused:
            self.work.start(8519, TICKET, SOURCE)
        self.assertIn("A later ticket replaced ticket 8519", str(refused.exception))
        self.assertEqual("next", self.read("ticket.md"))

    def test_starts_no_ticket_a_second_time_when_a_late_request_arrives(self):
        self.work.start(8519, TICKET, SOURCE)
        self.end()
        self.work.start(8520, "next", archive({"new": "x"}))
        for ended in (False, True):
            with self.subTest(ended=ended):
                if ended:
                    self.end()
                with self.assertRaises(work.Busy) as refused:
                    self.work.start(8519, TICKET, SOURCE)
                self.assertIn("replaced ticket 8519" if ended else "8520", str(refused.exception))
        self.assertEqual("next", self.read("ticket.md"))
        self.assertEqual(2, len(self.claude.said))

    def test_refuses_an_archive_that_it_cannot_unpack_and_types_nothing(self):
        outside = io.BytesIO()
        with tarfile.open(fileobj=outside, mode="w:gz") as tar:
            tar.addfile(tarfile.TarInfo("top/../../outside"))
        folders = io.BytesIO()
        with tarfile.open(fileobj=folders, mode="w:gz") as tar:
            folder = tarfile.TarInfo("top/empty")
            folder.type, folder.mode = tarfile.DIRTYPE, 0o755
            tar.addfile(folder)
        for broken in (b"not a tar", SOURCE[:40], outside.getvalue(), archive({}), folders.getvalue()):
            with self.subTest(broken=broken[:20]), self.assertRaises(work.BadSource):
                self.work.start(8519, TICKET, broken)
        self.assertEqual([], self.claude.said)
        self.assertFalse(os.path.exists(os.path.join(self.home.name, "outside")))


class Started:
    def __init__(self):
        self.answer = "working"
        self.started = []

    def start(self, number, ticket, archive):
        self.started.append((number, ticket, archive))
        if isinstance(self.answer, BaseException):
            raise self.answer
        return self.answer


class PutWorkTest(unittest.TestCase):
    def setUp(self):
        self.work = Started()
        server = relay.server(("127.0.0.1", 0), "hc", self.work)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.base = "http://127.0.0.1:%d" % server.server_address[1]

    def put(self, path="/work/8519", body=None):
        if body is None:
            body = json.dumps({"ticket": TICKET, "source": base64.b64encode(SOURCE).decode()}).encode()
        request = urllib.request.Request(self.base + path, data=body, method="PUT")
        try:
            with urllib.request.urlopen(request, timeout=10) as answer:
                return answer.status, json.load(answer)
        except urllib.error.HTTPError as refused:
            with refused:
                return refused.code, json.load(refused)

    def test_gives_the_number_the_text_and_the_source_to_the_work_and_answers_what_it_says(self):
        for said in ({"state": "working"}, {"state": "notStarted", "error": "why"}):
            self.work.answer = said
            self.assertEqual((200, said), self.put())
        self.assertEqual((8519, TICKET, SOURCE), self.work.started[0])

    def test_answers_why_it_started_nothing(self):
        causes = (
            (409, work.Busy("The work of ticket 1 is open.")),
            (409, claude_input.NotWaiting("No Claude Code waits.")),
            (400, work.BadSource("The source holds no file.")),
        )
        for status, cause in causes:
            with self.subTest(cause=cause):
                self.work.answer = cause
                self.assertEqual((status, {"error": str(cause)}), self.put())

    def test_says_to_free_the_disk_when_the_disk_cannot_take_the_source(self):
        for code in (errno.ENOSPC, errno.EDQUOT, errno.EROFS):
            with self.subTest(code=errno.errorcode[code]):
                self.work.answer = OSError(code, os.strerror(code))
                status, answer = self.put()
                self.assertEqual(500, status)
                self.assertIn(os.strerror(code), answer["error"])
                self.assertIn("Free the disk", answer["error"])

    def test_names_any_other_cause_as_it_is(self):
        causes = (OSError("git commit exited 1: nothing"), FileNotFoundError(errno.ENOENT, "No such file", "hc"), subprocess.TimeoutExpired("git", 120))
        for cause in causes:
            with self.subTest(cause=cause):
                self.work.answer = cause
                status, answer = self.put()
                self.assertEqual(500, status)
                self.assertIn(str(cause), answer["error"])
                self.assertIn("~/ticket, then call again", answer["error"])
                self.assertNotIn("disk", answer["error"])

    def test_refuses_a_request_that_is_not_work_and_gives_nothing_to_the_work(self):
        whole = {"ticket": "text", "source": "eA=="}
        bodies = [b"not json", b"[]", json.dumps({**whole, "ticket": 1}).encode()]
        bodies += [json.dumps({**whole, "source": source}).encode() for source in ("!", 1, None)]
        bodies += [json.dumps({"ticket": "text"}).encode(), b'{"ticket": "\\ud800", "source": "eA=="}']
        for body in bodies:
            with self.subTest(body=body):
                status, answer = self.put(body=body)
                self.assertEqual(400, status)
                self.assertIn("PUT /work/<number>", answer["error"])
        for path in ("/work/0", "/work/x", "/work/1/more", "/commands"):
            with self.subTest(path=path):
                self.assertEqual(400, self.put(path=path, body=json.dumps(whole).encode())[0])
        self.assertEqual([], self.work.started)

    def test_takes_a_source_over_the_limit_of_a_command_and_refuses_one_over_its_own(self):
        large = json.dumps({"ticket": "text", "source": "A" * 1000000}).encode()
        self.assertEqual(200, self.put(body=large)[0])
        with mock.patch.object(relay, "WORK_LIMIT", 100):
            status, answer = self.put()
        self.assertEqual(413, status)
        self.assertIn("100 bytes", answer["error"])


if __name__ == "__main__":
    unittest.main()
