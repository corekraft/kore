import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CLAUDE_OR_ACCEPTED_PROMPT = re.compile(
    r"claude-code|claude\.ai|\.claude\b|\.claude\.json|settings\.json|hasCompletedOnboarding|bypassPermissions"
    r"|skipDangerous|agent-writer",
    re.IGNORECASE,
)


class ImageTest(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(HERE, "Dockerfile")) as file:
            self.text = file.read()

    def test_starts_from_a_pinned_debian_and_from_no_image_of_kore(self):
        bases = re.findall(r"^FROM\s+(\S+)", self.text, re.MULTILINE)

        self.assertEqual(1, len(bases))
        self.assertRegex(bases[0], r"^debian:[a-z-]+@sha256:[0-9a-f]{64}$")

    def test_holds_no_claude_code_and_no_file_that_accepts_a_prompt(self):
        found = [line for line in self.text.splitlines() if CLAUDE_OR_ACCEPTED_PROMPT.search(line)]

        self.assertEqual([], found)

    def test_turns_the_updates_of_claude_code_off(self):
        settings = dict(re.findall(r"\b([A-Z_]+)=(\S+)", self.text))

        self.assertEqual("1", settings.get("DISABLE_AUTOUPDATER"))
        self.assertEqual("1", settings.get("DISABLE_UPDATES"))

    def test_holds_the_installer_and_the_pin_that_it_reads(self):
        copied = " ".join(re.findall(r"^COPY\s+(.+)$", self.text, re.MULTILINE)).split()

        for name in ("install_claude.py", "claude-release.json", "relay.py", "ws.py"):
            self.assertIn(name, copied)

    def test_holds_each_module_of_the_relay(self):
        copied = " ".join(re.findall(r"^COPY\s+(.+)$", self.text, re.MULTILINE)).split()
        modules = [name for name in os.listdir(HERE) if name.endswith(".py") and not name.startswith("test_")]

        self.assertEqual([], sorted(set(modules) - set(copied)))


if __name__ == "__main__":
    unittest.main()
