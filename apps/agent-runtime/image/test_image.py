import json
import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
MANAGED_SETTINGS = "/etc/claude-code/managed-settings.json"
MANAGED_SETTINGS_PATHS = re.compile(
    r"/etc/claude-code/managed-settings\.json|/etc/claude-code(?![/\w.-])|(?<![/\w.-])managed-settings\.json"
)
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
        found = [
            line
            for line in self.text.splitlines()
            if CLAUDE_OR_ACCEPTED_PROMPT.search(MANAGED_SETTINGS_PATHS.sub("", line))
        ]

        self.assertEqual([], found)

    def test_places_the_managed_settings_of_claude_code_where_only_root_changes_them(self):
        directory = "install -d -o root -g root -m 0755 %s;" % os.path.dirname(MANAGED_SETTINGS)
        copy = "COPY --chown=0:0 --chmod=0644 managed-settings.json %s\n" % MANAGED_SETTINGS

        self.assertIn(directory, self.text)
        self.assertIn(copy, self.text)
        self.assertLess(self.text.index(directory), self.text.index(copy))

    def test_turns_off_connectors_artifacts_and_nonessential_traffic_of_claude_code(self):
        with open(os.path.join(HERE, "managed-settings.json")) as file:
            settings = json.load(file)

        self.assertEqual(
            {
                "disableClaudeAiConnectors": True,
                "enableArtifact": False,
                "env": {"CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "DISABLE_TELEMETRY": "1"},
            },
            settings,
        )

    def test_turns_the_updates_of_claude_code_off(self):
        settings = dict(re.findall(r"\b([A-Z_]+)=(\S+)", self.text))

        self.assertEqual("1", settings.get("DISABLE_AUTOUPDATER"))
        self.assertEqual("1", settings.get("DISABLE_UPDATES"))

    def test_holds_the_installer_and_the_pin_that_it_reads(self):
        copied = " ".join(re.findall(r"^COPY\s+(.+)$", self.text, re.MULTILINE)).split()

        for name in ("install_claude.py", "claude-release.json", "relay.py", "ws.py"):
            self.assertIn(name, copied)


if __name__ == "__main__":
    unittest.main()
