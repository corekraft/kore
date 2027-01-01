import json
import os
import pathlib
import re
import select
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

import claude_input

IMAGE = pathlib.Path(__file__).parent
SENTENCE = "Read the file, then do the work."
IDLE = {"app": "claude-code", "state": "idle"}
DONE = {"app": "claude-code", "state": "done"}
ERROR = {"app": "claude-code", "msg": "API Error: 400 no", "state": "error"}
WORKING = {"app": "claude-code", "state": "working"}
TRUST = {"app": "claude-code", "kind": "permission", "msg": "trust this folder", "state": "blocked"}
PERMISSION = {"app": "claude-code", "kind": "permission", "msg": "approve Bash: touch x", "state": "blocked"}
QUESTION = {"app": "claude-code", "kind": "question", "msg": "answer: Which one? (a, b)", "state": "blocked"}

WAITS = {
    **dict.fromkeys(("empty-manual", "empty-auto", "empty-accept-edits", "empty-plan", "empty-bypass"), IDLE),
    "after-a-turn": DONE, "after-an-error": ERROR,
}

DOES_NOT_WAIT = {
    **dict.fromkeys(("typed-text", "typed-second-line", "menu-model", "menu-config", "menu-help"), IDLE),
    **dict.fromkeys(("history-search", "rewind", "transcript"), DONE),
    "working": WORKING,
    "trust-dialog": TRUST,
    "permission-prompt": PERMISSION,
    "question": QUESTION,
    **dict.fromkeys(("api-key-dialog", "bypass-warning", "agents-view"), None),
}


def screen(name):
    return (IMAGE / "screens" / (name + ".txt")).read_text()


class Hc:
    def __init__(self, status=IDLE, text=None, sent=(0, '{"started":true,"status":"idle","turn":3}'), after=None, folder=None):
        self.foreground = {"cwd": claude_input.work_folder() if folder is None else folder}
        self.status = [status, status if after is None else after[0]]
        self.turn = [3, 3 if after is None else after[1]]
        self.answers = {"read": (0, screen("empty-manual") if text is None else text), "send": sent}
        self.typed = []

    def __call__(self, argv, **options):
        verb = argv[1]
        if verb == "send":
            self.typed.append(argv[2:])
        later = 1 if self.typed else 0
        shown = (0, json.dumps({"name": "main", "status": self.status[later], "turn": self.turn[later], "foreground": self.foreground}))
        answer = self.answers.get(verb, shown)
        if isinstance(answer, BaseException):
            raise answer
        return subprocess.CompletedProcess(argv, answer[0], answer[1], "no such terminal\n" if answer[0] else "")


class SayTest(unittest.TestCase):
    def assert_types_nothing(self, hc, why):
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, run=hc)
        self.assertEqual([], hc.typed)
        self.assertIn(why, str(refused.exception))
        self.assertIn("call again", str(refused.exception))

    def test_types_the_sentence_once_with_no_force_when_the_input_line_is_empty(self):
        for name, status in WAITS.items():
            with self.subTest(screen=name):
                hc = Hc(status, screen(name))
                claude_input.say(SENTENCE, run=hc)
                self.assertEqual([["--json", "main", SENTENCE]], hc.typed)

    def test_types_into_an_empty_input_line_under_the_footer_of_auto_mode(self):
        hc = Hc(IDLE, screen("empty-auto"))

        claude_input.say(SENTENCE, run=hc)

        self.assertEqual([["--json", "main", SENTENCE]], hc.typed)

    def test_types_nothing_in_each_other_state(self):
        for name, status in DOES_NOT_WAIT.items():
            with self.subTest(screen=name):
                self.assert_types_nothing(Hc(status, screen(name)), "terminal main")

    def test_types_nothing_on_a_screen_that_it_does_not_know(self):
        rule = "─" * 40
        for text in ("", "a new screen\n", "%s\n❯\n%s\n  a new footer\n" % (rule, rule), "❯\n? for shortcuts\n"):
            with self.subTest(text=text):
                self.assert_types_nothing(Hc(IDLE, text), "empty input line")

    def test_types_nothing_when_the_screen_looks_right_but_claude_code_is_not_at_its_input(self):
        for status in (None, WORKING, TRUST, {"app": "other", "state": "idle"}, {"app": "claude-code", "state": "new"}):
            with self.subTest(status=status):
                self.assert_types_nothing(Hc(status), "terminal main")

    def test_says_to_wait_for_the_end_of_the_turn_while_claude_code_works(self):
        self.assert_types_nothing(Hc(WORKING), "Claude Code is working in terminal main. Wait until its turn ends")

    def test_types_nothing_and_names_the_cause_when_hc_cannot_say_what_the_terminal_shows(self):
        late = subprocess.TimeoutExpired("hc", 30)
        for broken, cause in (
            ({"get": (3, "")}, "hc get main --json exited 3: no such terminal"),
            ({"get": late}, "hc get main --json did not answer in 30 seconds"),
            ({"get": (0, "not json")}, "hc get main --json answered no JSON object"),
            ({"read": (1, "")}, "hc read main --lines 0 exited 1: no such terminal"),
            ({"read": late}, "hc read main --lines 0 did not answer in 30 seconds"),
        ):
            with self.subTest(broken=broken):
                hc = Hc()
                hc.answers.update(broken)
                self.assert_types_nothing(hc, cause)

    def test_sends_once_and_says_that_a_dialog_opened_when_hc_refuses(self):
        hc = Hc(sent=(9, ""))
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, run=hc)
        self.assertEqual(1, len(hc.typed))
        self.assertIn("A dialog opened", str(refused.exception))

    def test_gives_the_code_open_dialog_when_a_dialog_opened(self):
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, run=Hc(sent=(9, "")))
        self.assertEqual("OPEN_DIALOG", refused.exception.code)

    def test_gives_the_code_claude_working_while_claude_code_works(self):
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, run=Hc(WORKING))
        self.assertEqual("CLAUDE_WORKING", refused.exception.code)

    def test_gives_the_code_input_line_not_empty_when_the_input_line_holds_text(self):
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, run=Hc(IDLE, screen("typed-text")))
        self.assertEqual("INPUT_LINE_NOT_EMPTY", refused.exception.code)

    def test_gives_the_code_no_claude_code_when_no_claude_code_waits(self):
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, run=Hc(None))
        self.assertEqual("NO_CLAUDE_CODE", refused.exception.code)

    def test_sees_work_that_hc_did_not_see_start(self):
        answered = (0, '{"started":false,"status":"idle","turn":3}')
        for after in ((WORKING, 3), (QUESTION, 3), (DONE, 4)):
            with self.subTest(after=after):
                hc = Hc(sent=answered, after=after)
                claude_input.say(SENTENCE, run=hc)
                self.assertEqual(1, len(hc.typed))

    def assert_not_started(self, hc, cause):
        with self.assertRaises(claude_input.NotStarted) as failed:
            claude_input.say(SENTENCE, run=hc)
        self.assertEqual(1, len(hc.typed))
        self.assertIn(cause, str(failed.exception))
        self.assertIn("read terminal main before another call", str(failed.exception))

    def test_says_why_the_work_did_not_start_and_does_not_type_again(self):
        for sent, cause in (
            ((0, '{"started":false,"status":"idle","turn":3}'), "Claude Code did not start"),
            ((0, '{"started":null,"status":null,"turn":3}'), "Claude Code did not start"),
            ((0, "not json"), "Claude Code did not start"),
            ((1, ""), "hc send --json exited 1: no such terminal"),
            (subprocess.TimeoutExpired("hc", 90), "hc send --json did not answer in 90 seconds"),
        ):
            with self.subTest(sent=sent):
                self.assert_not_started(Hc(sent=sent), cause)

    def test_says_that_the_work_did_not_start_when_hc_cannot_be_read_after_the_sentence(self):
        class Lost(Hc):
            def __call__(self, argv, **options):
                if argv[1] == "get" and self.typed:
                    raise self.failure
                return super().__call__(argv, **options)

        for failure, cause in (
            (subprocess.TimeoutExpired("hc", 30), "hc get main --json did not answer in 30 seconds"),
            (OSError(11, "Resource temporarily unavailable"), "Resource temporarily unavailable"),
        ):
            with self.subTest(cause=cause):
                hc = Lost(sent=(0, '{"started":false,"status":"idle","turn":3}'))
                hc.failure = failure
                self.assert_not_started(hc, cause)


class FolderTest(unittest.TestCase):
    def test_types_nothing_into_a_claude_code_that_did_not_start_in_the_work_folder(self):
        for folder in ("/home/agent", claude_input.work_folder() + "/below", ""):
            hc = Hc(folder=folder)
            with self.subTest(folder=folder), self.assertRaisesRegex(claude_input.NotWaiting, "cd ~/work"):
                claude_input.say(SENTENCE, hc)
            self.assertEqual([], hc.typed)

    def test_gives_the_code_wrong_folder_when_claude_code_started_elsewhere(self):
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, Hc(folder="/home/agent"))
        self.assertEqual("WRONG_FOLDER", refused.exception.code)

    def test_types_nothing_when_hc_names_no_folder(self):
        for foreground in (None, {}, "made-up"):
            hc = Hc()
            hc.foreground = foreground
            with self.subTest(foreground=foreground), self.assertRaises(claude_input.NotWaiting):
                claude_input.say(SENTENCE, hc)
            self.assertEqual([], hc.typed)


class SandboxHc(Hc):
    def __init__(self, pid=22, foreground=None):
        super().__init__()
        self.pid = pid
        self.foreground = foreground

    def __call__(self, argv, **options):
        answered = super().__call__(argv, **options)
        if argv[1] == "get" and not answered.returncode:
            answered.stdout = json.dumps({**json.loads(answered.stdout), "pid": self.pid})
        return answered


RESTART = "The owner ends it, types cd ~/work and claude, and leaves it open. Then call again."
OPEN_AGAIN = "Run hc server status in the sandbox, open terminal main, then call again."
ELSEWHERE = "Claude Code in terminal main did not start in the folder ~/work. " + RESTART
UNREAD = "The relay cannot read the folder of Claude Code in terminal main: %s. %s"

SHELL = """
import fcntl, os, signal, sys, termios, time
fcntl.ioctl(0, termios.TIOCSCTTY, 0)
with open("/proc/self/comm", "w") as comm:
    comm.write("a) 5 b")
program = os.fork()
if program == 0:
    signal.signal(signal.SIGTTOU, signal.SIG_IGN)
    os.chdir(sys.argv[1])
    os.setpgid(0, 0)
    os.tcsetpgrp(0, os.getpgrp())
    os.write(1, b"ready\\n")
    time.sleep(60)
    os._exit(0)
os.waitpid(program, 0)
"""


class SandboxTerminalTest(unittest.TestCase):
    def setUp(self):
        made = tempfile.TemporaryDirectory()
        self.addCleanup(made.cleanup)
        self.home = pathlib.Path(made.name)
        home = mock.patch.dict(os.environ, {"HOME": made.name})
        home.start()
        self.addCleanup(home.stop)
        self.work = pathlib.Path(claude_input.work_folder())
        self.work.mkdir()

    def start_on_a_terminal(self, shell_folder, program_folder):
        terminal, inner = os.openpty()
        self.addCleanup(os.close, terminal)
        shell = subprocess.Popen(
            [sys.executable, "-B", "-c", SHELL, str(program_folder)],
            stdin=inner, stdout=inner, stderr=inner, cwd=shell_folder, start_new_session=True,
        )
        os.close(inner)
        self.addCleanup(shell.wait)
        self.addCleanup(shell.kill)
        said = b""
        while b"ready" not in said:
            self.assertTrue(select.select([terminal], [], [], 30)[0], said)
            said += os.read(terminal, 4096)
        return shell.pid

    def test_types_the_sentence_to_a_program_of_the_work_folder_when_hc_names_no_foreground(self):
        hc = SandboxHc(self.start_on_a_terminal(self.home, self.work))
        claude_input.say(SENTENCE, hc)
        self.assertEqual([["--json", "main", SENTENCE]], hc.typed)

    def test_types_nothing_into_a_program_of_another_folder_when_the_shell_is_in_the_work_folder(self):
        hc = SandboxHc(self.start_on_a_terminal(self.work, self.home))
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, hc)
        self.assertEqual(ELSEWHERE, str(refused.exception))
        self.assertEqual([], hc.typed)


class SandboxRefusalTest(unittest.TestCase):
    def setUp(self):
        made = tempfile.TemporaryDirectory()
        self.addCleanup(made.cleanup)
        self.proc = pathlib.Path(made.name)
        self.stat = self.proc / "22" / "stat"
        self.link = self.proc / "173" / "cwd"
        self.stat.parent.mkdir()
        self.link.parent.mkdir()

    def shell(self, group="173"):
        self.stat.write_text("22 (bash) S 15 22 22 34816 %s 4194304 0\n" % group)

    def program(self, folder=None):
        self.link.symlink_to(claude_input.work_folder() if folder is None else folder)

    def assert_refused(self, hc, message):
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, hc, self.proc)
        self.assertEqual(message, str(refused.exception))
        self.assertEqual([], hc.typed)

    def absent(self, path):
        return "[Errno 2] No such file or directory: '%s'" % path

    def test_refuses_an_answer_with_no_process_number_of_the_shell(self):
        self.shell()
        self.program()
        cause = "hc get main --json answered no foreground and no pid number"
        for pid in (None, "22", 22.0, True):
            with self.subTest(pid=pid):
                self.assert_refused(SandboxHc(pid), UNREAD % (cause, OPEN_AGAIN))

    def test_refuses_a_shell_with_no_stat_file(self):
        self.program()
        self.assert_refused(SandboxHc(), UNREAD % (self.absent(self.stat), OPEN_AGAIN))

    def test_refuses_a_stat_line_with_no_number_of_a_foreground_group(self):
        self.program()
        for line in ("", "22 (bash) S 15 22 22 34816", "22 bash S 15 22 22 34816 173 0", "22 (bash) S 15 22 22 34816 many 0"):
            self.stat.write_text(line)
            with self.subTest(line=line):
                self.assert_refused(SandboxHc(), UNREAD % ("%s holds no tpgid number" % self.stat, OPEN_AGAIN))

    def test_refuses_a_terminal_with_no_foreground_program(self):
        self.program()
        for group in ("-1", "0"):
            self.shell(group)
            cause = "%s names no foreground program: tpgid %s" % (self.stat, group)
            with self.subTest(group=group):
                self.assert_refused(SandboxHc(), UNREAD % (cause, RESTART))

    def test_refuses_a_foreground_program_with_no_folder_link(self):
        self.shell()
        self.assert_refused(SandboxHc(), UNREAD % (self.absent(self.link), RESTART))

    def test_refuses_a_foreground_program_that_changes_during_the_check(self):
        self.shell()
        self.program()
        real = os.readlink

        def change_after_the_folder(path, *arguments, **options):
            folder = real(path, *arguments, **options)
            if str(path) == str(self.link):
                self.shell("174")
            return folder

        cause = "the program in the foreground changed from group 173 to 174 during the check"
        then = "Leave Claude Code waiting in terminal main, then call again."
        with mock.patch.object(os, "readlink", change_after_the_folder):
            self.assert_refused(SandboxHc(), UNREAD % (cause, then))

    def test_takes_the_folder_from_hc_when_hc_names_a_foreground(self):
        self.shell()
        self.program("/")
        hc = SandboxHc(foreground={"cwd": claude_input.work_folder()})
        claude_input.say(SENTENCE, hc, self.proc)
        self.assertEqual(1, len(hc.typed))

    def test_gives_the_code_folder_unreadable_when_the_shell_has_no_stat_file(self):
        self.program()
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, SandboxHc(), self.proc)
        self.assertEqual("FOLDER_UNREADABLE", refused.exception.code)

    def test_reads_no_process_folder_when_hc_answers_a_foreground_without_one(self):
        self.shell()
        self.program()
        for foreground in ({}, False):
            with self.subTest(foreground=foreground):
                self.assert_refused(SandboxHc(foreground=foreground), ELSEWHERE)


class OddHcTest(unittest.TestCase):
    def test_says_that_claude_code_does_not_wait_when_hc_cannot_start(self):
        hc = Hc()
        hc.answers["get"] = OSError(11, "Resource temporarily unavailable")
        with self.assertRaisesRegex(claude_input.NotWaiting, "Resource temporarily unavailable.*hc server status"):
            claude_input.say(SENTENCE, hc)
        self.assertEqual([], hc.typed)
        with self.assertRaisesRegex(claude_input.HcFailed, "Resource temporarily unavailable"):
            claude_input.is_working(hc)

    def test_gives_the_code_terminal_no_answer_when_hc_cannot_start(self):
        hc = Hc()
        hc.answers["get"] = OSError(11, "Resource temporarily unavailable")
        with self.assertRaises(claude_input.NotWaiting) as refused:
            claude_input.say(SENTENCE, hc)
        self.assertEqual("TERMINAL_NO_ANSWER", refused.exception.code)

    def test_types_nothing_after_an_answer_of_an_unknown_kind(self):
        nested = Hc()
        nested.answers["get"] = (0, "[" * 200000)
        for hc in (Hc(status="x"), nested):
            with self.subTest(status=hc.status[0]), self.assertRaises(claude_input.NotWaiting):
                claude_input.say(SENTENCE, hc)
            self.assertEqual([], hc.typed)

    def test_says_not_started_for_each_odd_answer_after_the_sentence(self):
        silent = (0, '{"started":false}')
        for hc in (
            Hc(sent=(0, "[" * 200000)),
            Hc(sent=silent, after=(IDLE, "4")),
            Hc(sent=silent, after=(IDLE, None)),
            Hc(sent=silent, after=("x", 4)),
        ):
            with self.subTest(after=(hc.status[1], hc.turn[1])), self.assertRaises(claude_input.NotStarted):
                claude_input.say(SENTENCE, hc)


class WorkingTest(unittest.TestCase):
    def test_is_true_only_while_claude_code_works(self):
        for status, expected in ((WORKING, True), (IDLE, False), (QUESTION, False), (None, False)):
            with self.subTest(status=status):
                self.assertIs(expected, claude_input.is_working(Hc(status=status)))

    def test_does_not_take_a_failed_hc_for_a_wait(self):
        hc = Hc()
        hc.answers["get"] = (1, "")
        with self.assertRaises(claude_input.HcFailed) as failed:
            claude_input.is_working(hc)
        self.assertIn("no such terminal", str(failed.exception))


class ProbedVersionsTest(unittest.TestCase):
    def test_fails_when_a_pin_differs_from_the_version_of_the_screen_probe(self):
        again = "Probe the screens with the new version, store them in screens/, then set the version here."
        self.assertEqual("2.1.357", json.loads((IMAGE / "claude-release.json").read_text())["version"], again)
        self.assertEqual(["0.1.23"], re.findall(r"^ARG HC_VERSION=(\S+)$", (IMAGE / "Dockerfile").read_text(), re.M), again)


if __name__ == "__main__":
    unittest.main()
