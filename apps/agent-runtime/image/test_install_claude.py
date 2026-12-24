import contextlib
import hashlib
import io
import json
import os
import re
import stat
import tempfile
import threading
import traceback
import unittest
import unittest.mock
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import install_claude

HERE = os.path.dirname(os.path.abspath(__file__))
HOSTS = os.path.join(HERE, "..", "src", "main", "resources", "sandbox-egress-hosts.txt")
RELEASE = b"#!/bin/sh\necho ran >> \"$MARKER\"\n"


class Releases(BaseHTTPRequestHandler):
    served = []
    body = RELEASE
    missing = 0
    failure = None
    cookie = ""

    def log_message(self, format, *args):
        pass

    def do_GET(self):
        self.served.append(self.path)
        status = self.failure or (200 if self.path == "/1.2.3/linux-x64/claude" else 404)
        self.send_response(status)
        self.send_header("Set-Cookie", self.cookie)
        self.send_header("Content-Length", str(len(self.body) + self.missing))
        self.end_headers()
        self.wfile.write(self.body)


class InstallClaudeTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.target = os.path.join(self.directory.name, "bin", "claude")
        self.marker = os.path.join(self.directory.name, "ran")
        os.environ["MARKER"] = self.marker
        Releases.served = []
        Releases.body = RELEASE
        Releases.missing = 0
        Releases.failure = None
        Releases.cookie = ""
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Releases)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.base = "http://127.0.0.1:%d" % self.server.server_address[1]
        self.pin = {"version": "1.2.3", "platform": "linux-x64", "sha256": hashlib.sha256(RELEASE).hexdigest()}

    def install(self):
        install_claude.install(self.pin, self.target, self.base)

    def left_behind(self):
        folder = os.path.dirname(self.target)
        return sorted(os.listdir(folder)) if os.path.isdir(folder) else []

    def test_installs_the_pinned_release_as_a_program_and_does_not_run_it(self):
        self.install()

        with open(self.target, "rb") as file:
            self.assertEqual(RELEASE, file.read())
        self.assertTrue(os.stat(self.target).st_mode & stat.S_IXUSR)
        self.assertFalse(os.path.exists(self.marker))
        self.assertEqual(["claude"], self.left_behind())

    def test_refuses_a_download_with_a_wrong_checksum_and_leaves_no_program(self):
        Releases.body = RELEASE + b"changed"

        with self.assertRaises(install_claude.Refused) as refused:
            self.install()

        self.assertIn("is not the pinned one", str(refused.exception))
        self.assertEqual([], self.left_behind())

    def test_removes_a_program_that_is_not_the_pinned_one_when_the_download_is_refused_too(self):
        self.install()
        with open(self.target, "ab") as file:
            file.write(b"changed")
        Releases.body = b"other"

        with self.assertRaises(install_claude.Refused):
            self.install()

        self.assertEqual([], self.left_behind())

    def test_the_command_exits_with_a_code_that_says_if_a_new_start_can_help(self):
        for status, code in ((503, 1), (404, 3), (200, 3)):
            Releases.failure = status
            home = unittest.mock.patch.dict(os.environ, {"HOME": self.directory.name})
            with home, contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as ended:
                install_claude.main(self.base)

            self.assertEqual(code, ended.exception.code, status)

    def test_a_second_install_downloads_nothing(self):
        self.install()
        self.install()

        self.assertEqual(1, len(Releases.served))

    def test_sends_a_404_to_the_pin_in_git_and_not_to_the_egress_list(self):
        self.pin["version"] = "9.9.9"

        with self.assertRaises(install_claude.Refused) as refused:
            self.install()

        self.assertIn("404", str(refused.exception))
        self.assertIn("claude-release.json", str(refused.exception))
        self.assertNotIn("egress", str(refused.exception))
        self.assertEqual([], self.left_behind())

    def test_says_to_try_later_when_the_download_host_has_a_fault(self):
        Releases.failure = 503

        with self.assertRaises(install_claude.Refused) as refused:
            self.install()

        self.assertIn("503", str(refused.exception))
        self.assertIn("later", str(refused.exception))
        self.assertNotIn("egress", str(refused.exception))
        self.assertNotIn("claude-release.json", str(refused.exception))

    def test_says_that_a_download_that_stopped_early_can_be_tried_again(self):
        Releases.missing = 10

        with self.assertRaises(install_claude.Refused) as refused:
            self.install()

        self.assertIn("stopped 10 bytes early", str(refused.exception))
        self.assertIn("Start a new agent sandbox", str(refused.exception))
        self.assertEqual([], self.left_behind())

    def test_installs_at_the_next_try_after_a_download_that_stopped_early(self):
        Releases.missing = 10
        with self.assertRaises(install_claude.Refused):
            self.install()
        Releases.missing = 0

        self.install()

        with open(self.target, "rb") as file:
            self.assertEqual(RELEASE, file.read())
        self.assertEqual(["claude"], self.left_behind())

    def test_names_the_file_it_cannot_write_and_does_not_blame_the_egress_list(self):
        with open(os.path.dirname(self.target), "w"):
            pass

        with self.assertRaises(install_claude.Refused) as refused:
            self.install()

        self.assertIn("Cannot write " + self.target, str(refused.exception))
        self.assertNotIn("egress", str(refused.exception))

    def printed(self, environment, releases):
        with tempfile.TemporaryDirectory(dir=self.directory.name) as home, io.StringIO() as output:
            with (
                unittest.mock.patch.dict(os.environ, {"HOME": home, **environment}, clear=True),
                unittest.mock.patch.object(urllib.request, "_opener", None),
                unittest.mock.patch.object(install_claude.json, "load", return_value=self.pin),
                contextlib.redirect_stdout(output),
                contextlib.redirect_stderr(output),
            ):
                try:
                    install_claude.main(releases)
                except SystemExit as ended:
                    print("exit", ended.code)
                except Exception:
                    traceback.print_exc()
            return output.getvalue().replace(home, "~")

    def test_connects_directly_and_reads_no_proxy_setting(self):
        made_up = uuid.uuid4().hex
        for value in ("http:/user:%s@proxy.invalid" % made_up, "http://user:%s" % made_up):
            proxies = dict.fromkeys(("http_proxy", "https_proxy", "all_proxy"), value)
            for releases, outcome in ((self.base, "is at"), ("https://127.0.0.1:1", "Connection refused")):
                with self.subTest(value=value.replace(made_up, "made-up"), releases=releases):
                    said = self.printed(proxies, releases)

                    self.assertNotIn(made_up, said)
                    self.assertIn(outcome, said)
                    self.assertEqual(self.printed({}, releases), said)

    def test_prints_no_header_token_or_environment_value_when_it_fails_or_succeeds(self):
        made_up = uuid.uuid4().hex
        names = ("CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "MADE_UP_SETTING")
        Releases.cookie = made_up
        blocked = os.path.join(self.directory.name, "blocked")
        with open(blocked, "w"):
            pass
        for status, body, missing, releases, outcome, more in (
            (503, RELEASE, 0, self.base, "answered 503", {}),
            (404, RELEASE, 0, self.base, "answered 404", {}),
            (None, b"other", 0, self.base, "is not the pinned one", {}),
            (None, RELEASE, 10, self.base, "stopped 10 bytes early", {}),
            (None, RELEASE, 0, "https://127.0.0.1:1", "Connection refused", {}),
            (None, RELEASE, 0, self.base, "Cannot write", {"HOME": blocked}),
            (None, RELEASE, 0, self.base, "is at", {}),
        ):
            Releases.failure, Releases.body, Releases.missing = status, body, missing
            with self.subTest(outcome):
                said = self.printed({**dict.fromkeys(names, made_up), **more}, releases)

                self.assertIn(outcome, said)
                for hidden in (made_up, "Set-Cookie", "User-Agent", "Python-urllib", "Accept-Encoding"):
                    self.assertNotIn(hidden, said)

    def test_git_holds_an_exact_version_and_checksum_and_the_download_host_is_permitted(self):
        with open(os.path.join(HERE, "claude-release.json")) as file:
            pin = json.load(file)
        with open(HOSTS) as file:
            hosts = file.read().split()

        self.assertRegex(pin["version"], r"^\d+\.\d+\.\d+$")
        self.assertRegex(pin["sha256"], r"^[0-9a-f]{64}$")
        self.assertEqual("linux-x64", pin["platform"])
        self.assertEqual(
            ["api.anthropic.com", "claude.ai", "downloads.claude.ai", "platform.claude.com"], sorted(hosts)
        )
        self.assertIn(urllib.parse.urlsplit(install_claude.RELEASES).hostname, hosts)
        self.assertTrue(install_claude.RELEASES.startswith("https://"))


if __name__ == "__main__":
    unittest.main()
