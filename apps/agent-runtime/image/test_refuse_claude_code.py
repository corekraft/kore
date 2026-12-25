import os
import re
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))


class RefuseClaudeCodeTest(unittest.TestCase):
    def check(self, *paths):
        with tempfile.TemporaryDirectory() as root:
            for path in paths:
                full = os.path.join(root, path)
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "w"):
                    pass
            return self.run_on(root)

    def run_on(self, root):
        script = os.path.join(HERE, "refuse_claude_code.py")
        return subprocess.run([sys.executable, "-B", script, root], capture_output=True, text=True, timeout=30)

    def test_refuses_an_image_that_holds_claude_code_in_any_of_its_forms(self):
        for path in (
            "usr/lib/node_modules/@anthropic-ai/claude-code/cli.js",
            "home/agent/.local/bin/claude",
            "home/agent/.local/share/claude/versions/2.1.357",
            "home/agent/.claude/settings.json",
            "home/agent/.claude.json",
        ):
            with self.subTest(path=path):
                ran = self.check(path)

                self.assertEqual(1, ran.returncode)
                self.assertIn("holds Claude Code", ran.stderr)
                self.assertIn(path.split("/")[-2], ran.stderr)

    def test_accepts_the_installer_and_its_pin_which_are_not_claude_code(self):
        ran = self.check("usr/local/lib/kore/install_claude.py", "usr/local/lib/kore/claude-release.json")

        self.assertEqual(0, ran.returncode, ran.stderr)

    @unittest.skipIf(os.geteuid() == 0, "user 0 reads a folder that has no permission bits")
    def test_refuses_an_image_with_a_folder_that_it_cannot_read(self):
        with tempfile.TemporaryDirectory() as root:
            closed = os.path.join(root, "closed")
            os.mkdir(closed, 0)
            try:
                ran = self.run_on(root)
            finally:
                os.chmod(closed, 0o700)

        self.assertEqual(1, ran.returncode)
        self.assertIn("Cannot read %s" % closed, ran.stderr)

    def test_is_the_last_step_of_the_image_build_that_can_change_a_file(self):
        with open(os.path.join(HERE, "Dockerfile")) as file:
            text = file.read().replace("\\\n", " ")
        steps = [line for line in text.splitlines() if re.match(r"(RUN|COPY|ADD)\s", line)]

        self.assertEqual("RUN python3 -B /usr/local/lib/kore/refuse_claude_code.py /", steps[-1])
        self.assertIn("refuse_claude_code.py", " ".join(line for line in steps if line.startswith("COPY")))
        self.assertEqual("USER 1000:1000", re.findall(r"^USER .*$", text, re.MULTILINE)[-1])


if __name__ == "__main__":
    unittest.main()
