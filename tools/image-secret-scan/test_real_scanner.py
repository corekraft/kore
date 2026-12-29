import base64
import gzip
import lzma
import pathlib
import random
import shutil
import string
import unittest

import archives
import scan
from test_archives import tar_of, zip_of
from test_image_file import ImageCase

ELF = pathlib.Path("/bin/true").read_bytes()
PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
CLASS = b"\xca\xfe\xba\xbe\x00\x00\x00\x3d" + b"\x00" * 64
OWN_RULES = ("claude-token", "age-secret-key", "pem-private-key")
AOT = b"\xa2\xab\x0b\xf0" + b"\x00" * 4096
SVG = b'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg">\n'
PDF = b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"


def made_up(prefix, alphabet, length):
    return prefix + "".join(random.choice(alphabet) for _ in range(length))


def claude_token():
    return made_up("sk-" + "ant-api03-", string.ascii_letters + string.digits, 80).encode()


def age_key():
    return made_up("AGE-SECRET-" + "KEY-1", "QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L", 58).encode()


def pem_line(word):
    return "-----%s PRIVATE KEY-----\n" % word


def pem_key():
    body = made_up("", string.ascii_letters + string.digits, 64)
    return (pem_line("BEGIN") + body + "\n" + pem_line("END")).encode()


def database(rest):
    return ("jdbc:" + "postgresql://" + rest).encode()


def constant(text, next_tag=b"\x0c"):
    return b"\x01" + len(text).to_bytes(2, "big") + text + next_tag + b"\x00\x01"


class RealScannerCase(ImageCase):
    def scanner(self):
        found = shutil.which("trufflehog")
        self.assertIsNotNone(found, "No trufflehog on PATH. Run `mise install trufflehog`, then run the tests again.")
        return found

    def findings(self, *layers, run=scan.scanner_process, **image):
        return scan.scan(self.image(*layers, **image)[1], run, self.scanner())

    def found(self, *layers, **image):
        findings = self.findings(*layers, **image)
        return sorted({(finding["place"], finding["rule"]) for finding in findings if finding["rule"] in OWN_RULES})


class FindsTest(RealScannerCase):
    def test_finds_a_token_in_a_binary_file_of_each_kind(self):
        files = [
            (name, header + b"\x00" + claude_token() + b"\x00")
            for name, header in (
                ("bin/tool", ELF),
                ("app/logo.png", PNG),
                ("app/App.class", CLASS),
                ("app/aot/app.aot", AOT),
                ("app/icon.svg", SVG),
                ("app/doc.pdf", PDF),
            )
        ]

        self.assertEqual(sorted(("layer 1: " + name, "claude-token") for name, _ in files), self.found(files))

    def test_finds_a_token_in_an_archive_inside_an_archive_and_in_a_packed_stream(self):
        inner = zip_of("App.class", CLASS + claude_token())
        files = [
            ("app/a.jar", zip_of("lib/inner.jar", inner)),
            ("app/logs.tar.gz", gzip.compress(tar_of([("log.txt", claude_token())]))),
        ]

        self.assertEqual(
            [
                ("layer 1: app/a.jar!lib/inner.jar!App.class", "claude-token"),
                ("layer 1: app/logs.tar.gz!log.txt", "claude-token"),
            ],
            self.found(files),
        )

    def test_finds_each_own_rule_in_a_deleted_file_a_packed_file_and_the_environment(self):
        first = [("app/gone", age_key()), ("app/key.xz", lzma.compress(pem_key()))]

        found = self.found(first, [("app/.wh.gone", b"")], env=["TOKEN=" + claude_token().decode()])

        self.assertEqual(
            [
                ("configuration: env/TOKEN", "claude-token"),
                ("layer 1: app/gone", "age-secret-key"),
                ("layer 1: app/key.xz", "pem-private-key"),
            ],
            found,
        )

    def test_finds_a_token_on_a_line_that_asks_the_scanner_to_ignore_it(self):
        files = [("app/env", claude_token() + b" # trufflehog:ignore\n")]

        self.assertEqual([("layer 1: app/env", "claude-token")], self.found(files))


class PassesTest(RealScannerCase):
    def test_passes_an_image_with_no_secret_in_it(self):
        files = [("bin/tool", ELF), ("app/notes.zip", zip_of("a.txt", b"hello")), ("app/logo.png", PNG)]

        self.assertEqual([], self.findings(files, env=["PATH=/bin"]))


class LocalDatabaseAddressTest(RealScannerCase):
    def addresses(self, files):
        return sorted({finding["place"] for finding in self.findings(files) if finding["rule"] == "JDBC"})

    def test_passes_a_local_address_without_parameters(self):
        files = [
            ("app/name", database("localhost")),
            ("app/number", database("127.0.0.1")),
            ("app/port", database("localhost:5432")),
            ("app/path", database("127.0.0.1:6543/app_db-1")),
            ("app/App.class", CLASS + constant(database("localhost:5432/app"))),
            ("app/Field.class", CLASS + constant(database("localhost:5432/app"), b"\x09")),
            ("app/String.class", CLASS + constant(database("localhost:5432/app"), b"\x08")),
            ("app/dump.aot", AOT + database("localhost:5432/app") + b"\x00\x00next"),
            ("app/two.yaml", b"url: " + database("localhost/app") + b"\r\ntest: " + database("localhost/app_test") + b"\n"),
        ]

        self.assertEqual([], self.findings(files))

    def test_finds_a_local_address_with_a_parameter_or_a_credential_and_a_remote_address(self):
        word = made_up("", string.ascii_letters + string.digits, 24)
        key = "pass" + "word"
        files = [
            ("app/at", database("app:" + word + "@localhost:5432/app")),
            ("app/query", database("localhost:5432/app?" + key + "=" + word)),
            ("app/semicolon", database("127.0.0.1/app;" + key + "=" + word)),
            ("app/user", database("localhost/app?user=" + word)),
            ("app/remote", database("db.internal.example:5432/app")),
            ("app/like-local", database("localhost.example.org:5432/app")),
        ]

        self.assertEqual(sorted("layer 1: " + name for name, _ in files), self.addresses(files))

    def test_finds_a_local_address_that_the_file_continues_after_the_match_of_the_scanner(self):
        word = made_up("", string.ascii_letters + string.digits, 24)
        key = "pass" + "word"
        query = "?" + key + "=" + word
        other = ",db.internal.example:5432/app" + query
        files = [
            ("app/hosts", database("localhost:5432" + other)),
            ("app/comma", database("localhost:5432/app" + other)),
            ("app/space", database("localhost/app " + query)),
            ("app/quote", database('localhost/app"' + query)),
            ("app/bracket", database("localhost/app{x}" + query)),
            ("app/tab", database("localhost/app\t" + key + "=" + word)),
            ("app/long", database("localhost/" + "a" * 600 + query)),
            ("app/accent", database("localhost/app") + ("\u00e9" + query).encode()),
            ("app/feed", database("localhost/app") + b"\x0c" + query.encode()),
            ("app/wide", database("localhost/app\t" + key + "=" + word).decode().encode("utf-16-le")),
            ("app/later", database("localhost/app") + b"\n" + database("localhost/app " + query)),
            ("app/packed", base64.b64encode(database("localhost/app" + other)) + b"\n" + database("localhost/app")),
        ]

        self.assertEqual(sorted("layer 1: " + name for name, _ in files), self.addresses(files))

    def test_finds_a_token_that_is_the_database_name_of_a_local_address(self):
        files = [("app/env", database("localhost:5432/") + claude_token())]

        self.assertEqual([("layer 1: app/env", "claude-token")], self.found(files))

    def test_finds_the_second_address_of_a_file_that_also_holds_a_plain_local_one(self):
        second = database("db.internal.example:5432/app")
        files = [("app/App.class", CLASS + constant(database("localhost/app")) + constant(second))]

        self.assertEqual(["layer 1: app/App.class"], self.addresses(files))


class StopsTest(RealScannerCase):
    def test_stops_at_a_file_that_the_real_scanner_cannot_finish(self):
        def no_time(command):
            limited = ["--archive-timeout=1ns" if part.startswith("--archive-timeout") else part for part in command]
            return scan.scanner_process(limited)

        with self.assertRaises(archives.ScanError) as raised:
            self.findings([("app/notes", b"hello\n" * 1000)], run=no_time)

        self.assertIn("did not read", str(raised.exception))


if __name__ == "__main__":
    unittest.main()
