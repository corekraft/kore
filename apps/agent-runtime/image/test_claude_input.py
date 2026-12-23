import json
import os
import subprocess
import unittest

import claude_input

SCREENS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "screens")
SENTENCE = "Read the file, then do the work."
IDLE = {"app": "claude-code", "state": "idle"}
DONE = {"app": "claude-code", "state": "done"}
ERROR = {"app": "claude-code", "msg": "API Error: 400 no", "state": "error"}
WORKING = {"app": "claude-code", "state": "working"}
TRUST = {"app": "claude-code", "kind": "permission", "msg": "trust this folder", "state": "blocked"}
PERMISSION = {"app": "claude-code", "kind": "permission", "msg": "approve Bash: touch x", "state": "blocked"}
QUESTION = {"app": "claude-code", "kind": "question", "msg": "answer: Which one? (a, b)", "state": "blocked"}

WAITS = {
    "empty-manual": IDLE,
    "empty-auto": IDLE,
    "empty-accept-edits": IDLE,
    "empty-plan": IDLE,
    "empty-bypass": IDLE,
    "after-a-turn": DONE,
    "after-an-error": ERROR,
}

DOES_NOT_WAIT = {
    "typed-text": IDLE,
    "typed-second-line": IDLE,
    "menu-model": IDLE,
    "menu-config": IDLE,
    "menu-help": IDLE,
    "history-search": DONE,
    "rewind": DONE,
    "transcript": DONE,
    "working": WORKING,
    "trust-dialog": TRUST,
    "permission-prompt": PERMISSION,
    "question": QUESTION,
    "api-key-dialog": None,
    "bypass-warning": None,
    "agents-view": None,
}


def screen(name):
    with open(os.path.join(SCREENS, name + ".txt")) as file:
        return file.read()


class Hc:
    def __init__(self, status=IDLE, text=None, sent=(0, '{"started":true,"status":"idle","turn":3}'), after=None):
        self.status = [status, status if after is None else after[0]]
        self.turn = [3, 3 if after is None else after[1]]
        self.answers = {"read": (0, screen("empty-manual") if text is None else text), "send": sent}
        self.typed = []

    def __call__(self, argv, **options):
        verb = argv[1]
        if verb == "send":
            self.typed.append(argv[2:])
        if verb == "get" and verb not in self.answers:
            later = 1 if self.typed else 0
            return self.done(argv, (0, json.dumps({"name": "main", "status": self.status[later], "turn": self.turn[later]})))
        return self.done(argv, self.answers[verb])

    def done(self, argv, answer):
        if isinstance(answer, BaseException):
            raise answer
        return subprocess.CompletedProcess(argv, answer[0], answer[1], "")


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
                self.assertTrue(claude_input.say(SENTENCE, run=hc))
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

    def test_types_nothing_when_hc_cannot_say_what_the_terminal_shows(self):
        late = subprocess.TimeoutExpired("hc", 30)
        for broken in ({"get": (3, "")}, {"get": late}, {"get": (0, "not json")}, {"read": (1, "")}, {"read": late}):
            with self.subTest(broken=broken):
                hc = Hc()
                hc.answers.update(broken)
                self.assert_types_nothing(hc, "terminal main")

    def test_types_nothing_when_hc_refuses_because_a_dialog_opened(self):
        with self.assertRaises(claude_input.NotWaiting):
            claude_input.say(SENTENCE, run=Hc(sent=(9, "")))

    def test_sees_work_that_hc_did_not_see_start(self):
        answered = (0, '{"started":false,"status":"idle","turn":3}')
        for after in ((WORKING, 3), (QUESTION, 3), (DONE, 4)):
            with self.subTest(after=after):
                hc = Hc(sent=answered, after=after)
                self.assertTrue(claude_input.say(SENTENCE, run=hc))
                self.assertEqual(1, len(hc.typed))

    def test_says_that_the_work_did_not_start_and_does_not_type_again(self):
        unsure = (
            (0, '{"started":false,"status":"idle","turn":0}'),
            (0, '{"started":null,"status":null,"turn":0}'),
            (0, "not json"),
            (1, ""),
            subprocess.TimeoutExpired("hc", 90),
        )
        for sent in unsure:
            with self.subTest(sent=sent):
                hc = Hc(sent=sent)
                self.assertFalse(claude_input.say(SENTENCE, run=hc))
                self.assertEqual(1, len(hc.typed))


if __name__ == "__main__":
    unittest.main()
