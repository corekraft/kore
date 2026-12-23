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


    def test_finds_a_private_key_that_a_file_holds_as_base64(self):
        files = [("app/key.b64", base64.b64encode(pem_key()))]

        found = {(finding["place"], finding["rule"]) for finding in self.findings(files)}

        self.assertIn(("layer 1: app/key.b64", "PrivateKey"), found)


class PassesTest(RealScannerCase):
    def test_passes_an_image_with_no_secret_in_it(self):
        files = [("bin/tool", ELF), ("app/notes.zip", zip_of("a.txt", b"hello")), ("app/logo.png", PNG)]

        self.assertEqual([], self.findings(files, env=["PATH=/bin"]))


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
