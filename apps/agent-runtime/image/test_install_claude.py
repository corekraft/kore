import contextlib
import hashlib
import io
import json
import os
import re
import stat
import tempfile
import threading
import time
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
SETTINGS = os.path.join(HERE, "..", "src", "main", "kotlin", "dev", "kore", "agentruntime", "settings", "AgentRuntimeSettings.kt")
CHART = os.path.join(HERE, "..", "charts", "workload", "values.yaml")
RELEASE = b"#!/bin/sh\necho ran >> \"$MARKER\"\n"


def answer(status, start=0, sent=None, body=RELEASE, stall=False, sized=True):
    return status, start, sent, body, stall, sized


class Releases(BaseHTTPRequestHandler):
    served = []
    ranges = []
    connections = []
    script = []
    body = RELEASE
    missing = 0
    failure = None
    cookie = ""

    def log_message(self, format, *args):
        pass

    def do_GET(self):
        self.served.append(self.path)
        self.ranges.append(self.headers.get("Range"))
        self.connections.append(self.headers.get("Connection"))
        if self.script:
            self.part(*self.script.pop(0))
            return
        status = self.failure or (200 if self.path == "/1.2.3/linux-x64/claude" else 404)
        self.send_response(status)
        self.send_header("Set-Cookie", self.cookie)
        self.send_header("Content-Length", str(len(self.body) + self.missing))
        self.end_headers()
        self.wfile.write(self.body)

    def part(self, status, start, sent, body, stall, sized):
        if status == 0:
            return
        rest = body[start:]
        self.send_response(status)
        if status == 206:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, len(body) - 1, len(body)))
        if status == 302:
            self.send_header("Location", self.path)
        if sized:
            self.send_header("Content-Length", str(len(rest)))
        self.end_headers()
        self.wfile.write(rest[:sent])
        if stall:
            self.wfile.flush()
            time.sleep(2)


class InstallClaudeTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.target = os.path.join(self.directory.name, "bin", "claude")
        self.marker = os.path.join(self.directory.name, "ran")
        os.environ["MARKER"] = self.marker
        Releases.served = []
        Releases.ranges = []
        Releases.connections = []
        Releases.script = []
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

    def installed(self):
        with open(self.target, "rb") as file:
            return file.read()

    def refusal(self):
        with self.assertRaises(install_claude.Refused) as refused:
            self.install()
        self.assertEqual([], self.left_behind())
        return refused.exception

    def test_asks_for_the_rest_after_a_download_that_stopped_early_and_installs(self):
        Releases.script = [answer(200, sent=10), answer(206, 10)]

        self.install()

        self.assertEqual(RELEASE, self.installed())
        self.assertEqual([None, "bytes=10-"], Releases.ranges)

    def test_sends_no_connection_close_so_the_host_keeps_the_connection_open(self):
        with unittest.mock.patch.object(Releases, "protocol_version", "HTTP/1.1"):
            self.install()

        self.assertEqual(RELEASE, self.installed())
        self.assertEqual([None], Releases.connections)

    def test_asks_for_the_rest_after_a_download_that_broke_off_and_installs(self):
        Releases.script = [answer(200, sent=10, stall=True), answer(206, 10)]

        with unittest.mock.patch.object(install_claude, "ANSWER_SECONDS", 0.5):
            self.install()

        self.assertEqual(RELEASE, self.installed())
        self.assertEqual([None, "bytes=10-"], Releases.ranges)

    def test_refuses_with_the_byte_count_after_five_more_requests_that_each_stopped_early(self):
        parts = [answer(206, start, 2) for start in range(2, 12, 2)]
        Releases.script = [answer(200, sent=2), *parts, answer(206, 12)]

        refused = self.refusal()

        self.assertIn("stopped %d bytes early" % (len(RELEASE) - 12), str(refused))
        self.assertEqual(1, refused.exit_code)
        self.assertEqual(6, len(Releases.served))

    def test_stops_asking_when_a_request_brings_no_new_byte(self):
        Releases.script = [answer(200, sent=10), answer(206, 10, 0), answer(206, 10)]

        refused = self.refusal()

        self.assertIn("stopped %d bytes early" % (len(RELEASE) - 10), str(refused))
        self.assertEqual(2, len(Releases.served))

    def test_begins_again_when_the_host_answers_the_whole_release_to_a_range(self):
        Releases.script = [answer(200, sent=10), answer(200)]

        self.install()

        self.assertEqual(RELEASE, self.installed())
        self.assertEqual([None, "bytes=10-"], Releases.ranges)

    def test_does_not_append_a_part_with_another_start_and_begins_again_from_byte_0(self):
        Releases.script = [answer(200, sent=10), answer(206, 0), answer(200)]

        self.install()

        self.assertEqual(RELEASE, self.installed())
        self.assertEqual([None, "bytes=10-", None], Releases.ranges)

    def test_refuses_an_answer_that_gives_no_content_length(self):
        Releases.script = [answer(200, sized=False)]

        refused = self.refusal()

        self.assertIn("gave no Content-Length", str(refused))
        self.assertEqual(3, refused.exit_code)

    def test_refuses_a_redirect_and_does_not_follow_it(self):
        Releases.script = [answer(302), answer(200)]

        refused = self.refusal()

        self.assertIn("sent a redirect (302)", str(refused))
        self.assertEqual(3, refused.exit_code)
        self.assertEqual(1, len(Releases.served))

    def test_refuses_by_sha256_a_rest_whose_bytes_are_not_the_pinned_ones(self):
        Releases.script = [answer(200, sent=10), answer(206, 10, body=b"x" * len(RELEASE))]

        refused = self.refusal()

        self.assertIn("is not the pinned one", str(refused))
        self.assertEqual(3, refused.exit_code)

    def test_stops_at_its_overall_limit_and_says_how_much_is_missing(self):
        Releases.script = [answer(200, sent=10, stall=True)]

        with unittest.mock.patch.object(install_claude, "TOTAL_SECONDS", 0.5):
            refused = self.refusal()

        self.assertIn("stopped %d bytes early" % (len(RELEASE) - 10), str(refused))
        self.assertIn("no end after 0.5 seconds", str(refused))
        self.assertEqual(1, refused.exit_code)
        self.assertEqual(1, len(Releases.served))

    def test_its_overall_limit_ends_before_the_install_limit_of_the_service(self):
        for path, pattern in (
            (SETTINGS, r"installTimeoutSeconds: Long = (\d+)"),
            (CHART, r"(?m)^  installTimeoutSeconds: (\d+)$"),
        ):
            with open(path) as file:
                limit = int(re.search(pattern, file.read())[1])

            self.assertLessEqual(install_claude.TOTAL_SECONDS, limit - 30, path)

    def test_names_the_fault_when_the_request_for_the_rest_fails(self):
        Releases.script = [answer(200, sent=10), answer(0)]

        refused = self.refusal()

        self.assertIn("stopped %d bytes early" % (len(RELEASE) - 10), str(refused))
        self.assertIn("Remote end closed connection", str(refused))
        self.assertEqual(1, refused.exit_code)

    def test_does_not_blame_the_egress_list_when_the_host_answers_with_no_usable_part(self):
        Releases.script = [answer(206, 5) for _ in range(6)]

        refused = self.refusal()

        self.assertIn("sent no usable answer", str(refused))
        self.assertIn("owner of agent-runtime", str(refused))
        self.assertNotIn("egress", str(refused))
        self.assertEqual(6, len(Releases.served))

    def test_reports_no_usable_answer_when_only_wrong_parts_follow_a_download_that_stopped_early(self):
        Releases.script = [answer(200, sent=10), *(answer(206, 5) for _ in range(5))]

        refused = self.refusal()

        self.assertIn("no answer held the part that the installer asked for", str(refused))
        self.assertNotIn("bytes early", str(refused))
        self.assertNotIn("egress", str(refused))
        self.assertEqual(6, len(Releases.served))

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
