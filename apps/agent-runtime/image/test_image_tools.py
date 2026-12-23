import os
import re
import unittest

import check_tools

HERE = os.path.dirname(os.path.abspath(__file__))


class ToolsImageTest(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(HERE, "Dockerfile")) as file:
            text = file.read().replace("\\\n", " ")
        self.instructions = [line.strip() for line in text.splitlines() if line.strip()]
        self.text = "\n".join(self.instructions)

    def place(self, pattern):
        found = [index for index, line in enumerate(self.instructions) if re.search(pattern, line)]
        self.assertTrue(found, "no instruction matches " + pattern)
        return found[0]

    def test_installs_each_pinned_tool_of_one_commit_of_the_repository(self):
        self.assertIn('git fetch --quiet --depth 1 https://github.com/corekraft/kore.git "$KORE_COMMIT"', self.text)
        self.assertIn("^[0-9a-f]{40}$", self.text)
        self.assertIn("in_tools = ($0 == \"[tools]\")", self.text)
        self.assertRegex(self.text, r"\bmise install\s*(&&|;|$)")

    def test_checks_each_download_with_a_sha256(self):
        for line in self.instructions:
            downloads = len(re.findall(r"\bcurl -", line))
            self.assertEqual(downloads, len(re.findall(r"sha256sum --check", line)), line)

    def test_takes_a_token_only_as_a_build_secret(self):
        named = [line for line in self.instructions if "TOKEN" in line]

        self.assertEqual(1, len(named))
        self.assertIn("--mount=type=secret,id=github_token,env=GITHUB_TOKEN,required=false", named[0])

    def test_lets_no_tool_download_at_run_time(self):
        self.assertLess(self.place(r"\bmise install\b"), self.place(r"^ENV .*\bMISE_OFFLINE=1\b"))

    def test_holds_the_packages_of_the_harness_and_of_kore(self):
        install = self.instructions[self.place(r"\bnpm ci\b")]

        for name in ("harness", "kore"):
            self.assertIn(name, install)
        self.assertRegex(self.text, r"ENV .*\bNPM_CONFIG_PREFER_OFFLINE=true\b")

    def test_turns_prompt_suggestions_off(self):
        self.assertRegex(self.text, r"\bCLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=false\b")


class CheckToolsTest(unittest.TestCase):
    pins = {"node": "26.14.0", "npm:squawk-cli": "2.75.0", "yq": "4.54.2"}

    def test_reads_the_tool_table_and_nothing_else(self):
        text = '[settings]\nx = "1"\n[tools]\nnode = "26.14.0"\n"npm:squawk-cli" = "2.75.0"\nyq = "4.54.2"\n[tasks.build]\nrun = "y"\n'

        self.assertEqual(self.pins, check_tools.pins(text))

    def test_names_each_tool_that_is_absent_or_at_a_different_version(self):
        listed = {
            "node": [{"version": "26.14.0", "installed": True}],
            "npm:squawk-cli": [{"version": "2.74.0", "installed": True}],
            "yq": [{"version": "4.54.2", "installed": False}],
        }

        self.assertEqual(["npm:squawk-cli 2.75.0", "yq 4.54.2"], check_tools.missing(self.pins, listed))


if __name__ == "__main__":
    unittest.main()
