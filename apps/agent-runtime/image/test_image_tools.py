import os
import re
import tomllib
import unittest

import check_tools

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, "tools")


def load(*path):
    with open(os.path.join(*path), "rb") as file:
        return tomllib.load(file)


def versions(value):
    return value if isinstance(value, list) else [value]


class ToolListTest(unittest.TestCase):
    def setUp(self):
        self.listed = dict(load(TOOLS, "mise.toml")["tools"])
        self.repository = load(HERE, "..", "..", "..", ".mise.toml")

    def test_lists_each_tool_at_the_version_that_the_repository_pins(self):
        for name, version in self.listed.items():
            if name != "java":
                self.assertEqual(self.repository["tools"].get(name), version, name)

    def test_lists_each_java_version_that_a_task_of_the_repository_names(self):
        named = set(re.findall(r"java@(temurin-[0-9.+A-Z-]+)", str(self.repository["tasks"])))

        self.assertEqual(named, set(versions(self.listed["java"])))

    def test_lists_or_leaves_out_with_a_reason_each_tool_of_the_repository(self):
        listed = set(self.listed) - {"java"}
        left_out = set(check_tools.LEFT_OUT)

        self.assertEqual(set(), listed & left_out)
        self.assertEqual(set(self.repository["tools"]), listed | left_out)
        self.assertTrue(all(reason.strip() for reason in check_tools.LEFT_OUT.values()))

    def test_holds_a_checksum_for_each_listed_tool_and_version(self):
        locked = load(TOOLS, "mise.lock")["tools"]
        for name, wanted in self.listed.items():
            entries = {entry["version"]: entry for entry in locked.get(name, [])}
            for version in versions(wanted):
                entry = entries.get(version)
                self.assertIsNotNone(entry, "%s %s is not in the lock" % (name, version))
                graph = entry.get("aube") or entry.get("uv")
                if graph:
                    self.assertTrue(os.path.isdir(os.path.join(TOOLS, graph["path"])), graph["path"])
                    self.assertTrue(graph["digest"].startswith("sha256:"), name)
                else:
                    self.assertRegex(entry["platforms.linux-x64"]["checksum"], r"^sha256:[0-9a-f]{64}$", name)

    def test_has_a_command_that_runs_each_listed_tool(self):
        self.assertEqual(set(self.listed), set(check_tools.COMMANDS))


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

    def test_installs_only_what_the_lock_holds(self):
        copied = self.place(r"^COPY .*tools/ /home/agent/tools/")
        installed = self.place(r"\bmise install --locked\b")

        self.assertLess(copied, installed)

    def test_checks_each_download_with_a_sha256(self):
        for line in self.instructions:
            downloads = len(re.findall(r"\bcurl -", line))
            self.assertEqual(downloads, len(re.findall(r"sha256sum --check", line)), line)

    def test_needs_no_build_argument_from_the_workflow(self):
        self.assertRegex(self.text, r"(?m)^ARG KORE_COMMIT=[0-9a-f]{40}$")

    def test_takes_no_token(self):
        self.assertNotIn("TOKEN", self.text)

    def test_lets_no_tool_download_at_run_time(self):
        self.assertLess(self.place(r"\bmise install\b"), self.place(r"^ENV .*\bMISE_OFFLINE=1\b"))

    def test_lets_a_task_of_a_checkout_run_though_some_tools_are_left_out(self):
        for setting in ("MISE_AUTO_INSTALL", "MISE_EXEC_AUTO_INSTALL", "MISE_TASK_RUN_AUTO_INSTALL"):
            self.assertRegex(self.text, r"ENV .*\b%s=false\b" % setting)

    def test_puts_the_locked_npm_tool_at_the_plain_version_that_a_checkout_asks_for(self):
        install = self.instructions[self.place(r"\bmise install --locked\b")]

        self.assertIn('ln -s "$(mise where npm:squawk-cli)" "$HOME/.local/share/mise/installs/npm-squawk-cli/', install)
        version = load(TOOLS, "mise.toml")["tools"]["npm:squawk-cli"]
        self.assertIn('npm-squawk-cli/%s"' % version, install)

    def test_holds_the_packages_of_the_harness_and_of_kore(self):
        install = self.instructions[self.place(r"\bnpm ci\b")]

        for name in ("harness", "kore"):
            self.assertIn(name, install)
        self.assertRegex(self.text, r"ENV .*\bNPM_CONFIG_PREFER_OFFLINE=true\b")

    def test_turns_prompt_suggestions_off(self):
        self.assertRegex(self.text, r"\bCLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=false\b")


class CheckToolsTest(unittest.TestCase):
    def test_names_each_tool_that_is_absent_or_does_not_run(self):
        ran = []

        def run(command):
            ran.append(command)
            return 0 if command[3] == "node@26.14.0" else 1

        failed = check_tools.broken({"node": "26.14.0", "yq": "4.54.2"}, run)

        self.assertEqual(["yq 4.54.2"], failed)
        self.assertEqual(["mise", "exec", "--no-deps", "node@26.14.0", "--", "node", "--version"], ran[0])


if __name__ == "__main__":
    unittest.main()
