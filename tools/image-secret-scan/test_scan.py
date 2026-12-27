import base64
import hashlib
import json
import os
import pathlib
import random
import shutil
import string
import subprocess
import tempfile
import time
import unittest
from unittest import mock

import scan
from test_image_file import ImageCase

FINISHED = {"level": "info-0", "msg": "finished scanning"}
MARK = b"PLANTED-SECRET"
VALUE = MARK + b"-7f3a"


def fake_scanner(exit_code=None, log=(), seen=None):
    def run(command):
        folder = pathlib.Path(command[-1])
        results = []
        for path in sorted(folder.iterdir()):
            data = path.read_bytes()
            if seen is not None:
                seen.append(data)
            for number, line in enumerate(data.split(b"\n"), start=1):
                if MARK in line:
                    source = {"Filesystem": {"file": str(path), "line": number}}
                    result = {"SourceMetadata": {"Data": source}, "DetectorName": "CustomRegex", "ExtraData": {"name": "planted"}, "Raw": VALUE.decode()}
                    results.append(json.dumps(result))
        code = exit_code if exit_code is not None else 183 if results else 0
        return code, "\n".join(results), "\n".join(["a banner", *(json.dumps(entry) for entry in (FINISHED, *log))])

    return run


PEM_KINDS = (("PRIVATE KEY", 2375), ("RSA PRIVATE KEY", 2349), ("EC PRIVATE KEY", 121), ("PRIVATE KEY", 48), ("OPENSSH PRIVATE KEY", 330))


def pem_key(label, size):
    text = base64.b64encode(os.urandom(size)).decode()
    mark = "-----%s " + label + "-----"
    return "\n".join([mark % "BEGIN", *(text[at : at + 64] for at in range(0, len(text), 64)), mark % "END", ""]).encode()


class ScanCase(ImageCase):
    def scan(self, image, run=None):
        return scan.scan(image[1], run or fake_scanner(), "trufflehog")

    def found(self, image, run=None):
        return [(finding["place"], finding["rule"]) for finding in self.scan(image, run)]


class FindingsTest(ScanCase):
    def test_gives_no_finding_for_an_image_without_a_secret(self):
        self.assertEqual([], self.scan(self.image([("app/readme", b"hello\n")])))

    def test_names_the_place_the_line_the_rule_and_the_sha256_of_the_file_and_no_value(self):
        content = b"first\nkey=" + VALUE + b"\n"

        findings = self.scan(self.image([("app/env", content)]))

        digest = hashlib.sha256(content).hexdigest()
        self.assertEqual([{"place": "layer 1: app/env", "path": "app/env", "line": 2, "rule": "planted", "sha256": digest}], findings)

    def test_finds_text_that_a_file_holds_as_utf_16(self):
        for encoding in ("utf-16-le", "utf-16-be"):
            with self.subTest(encoding):
                image = self.image([("app/strings", b"\x00\x01" + VALUE.decode().encode(encoding))])

                self.assertIn(("layer 1: app/strings", "planted"), self.found(image))

    def test_finds_a_private_key_of_each_kind_in_lines_in_crlf_lines_and_in_one_escaped_line(self):
        for label, size in PEM_KINDS:
            for line_end in (b"\n", b"\r\n", b"\\n"):
                with self.subTest(label=label, size=size, line_end=line_end):
                    content = b"note\n" + pem_key(label, size).replace(b"\n", line_end)

                    findings = self.scan(self.image([("app/key.pem", content)]))
                    self.assertEqual([("pem-private-key", 2)], [(finding["rule"], finding["line"]) for finding in findings])

    def test_finds_a_private_key_in_each_form_that_text_and_code_write_it_in(self):
        begin, *body, end, _ = pem_key("PRIVATE KEY", 121).split(b"\n")
        lines = [begin, *body, end]
        forms = {
            "escaped twice": b"\\\\n".join(lines),
            "escaped three times": b"\\\\\\n".join(lines),
            "with no line break": b"".join(lines),
            "quoted lines joined with +": b" +\n".join(b'"%s\\n"' % line for line in lines),
            "quoted and escaped once more": b" + ".join(b'\\"%s\\\\n\\"' % line for line in lines),
            "with header lines": b"\n".join([begin, b"Proc-Type: 4,ENCRYPTED", b"DEK-Info: AES-128-CBC,AB", b"", *body, end]),
        }
        for form, content in forms.items():
            with self.subTest(form):
                self.assertEqual([("layer 1: a", "pem-private-key")], self.found(self.image([("a", content)])))

    def test_finds_a_private_key_that_a_file_holds_as_base64_as_a_kubeconfig_does(self):
        key = base64.b64encode(pem_key("RSA PRIVATE KEY", 1190))
        certificate = base64.b64encode(pem_key("CERTIFICATE", 900))
        wrapped = [key[at : at + 76] for at in range(0, len(key), 76)]
        cases = {
            "client-key-data": (b"client-certificate-data: %s\nclient-key-data: %s\n" % (certificate, key), 2),
            "wrapped at 76": (b"key: |\n  " + b"\n  ".join(wrapped), 2),
            "wrapped with escaped line breaks": (b'{"key": "%s"}' % b"\\n".join(wrapped), 1),
        }
        for case, (content, line) in cases.items():
            with self.subTest(case):
                findings = self.scan(self.image([("app/config", content)]))

                self.assertEqual([("pem-private-key", line)], [(finding["rule"], finding["line"]) for finding in findings])

    def test_passes_a_certificate_held_as_base64_and_text_that_only_starts_like_base64(self):
        certificate = base64.b64encode(pem_key("CERTIFICATE", 900))
        content = b"certificate-authority-data: %s\nbroken: LS0tLS1CRUdJTi!=\nshort: LS0tLS1CRUdJTiBQ\\" % certificate

        self.assertEqual([], self.found(self.image([("app/config", content)])))

    def test_reads_a_long_blank_run_after_a_header_name_in_a_short_time(self):
        content = pem_key("PRIVATE KEY", 0).split(b"\n")[0] + b"\nName:" + b" " * 300000
        started = time.monotonic()

        self.assertEqual([], self.found(self.image([("a", content)])))
        self.assertLess(time.monotonic() - started, 30)

    def test_takes_no_header_without_a_key_for_a_private_key(self):
        self.assertEqual([], self.found(self.image([("lib/x.so", b"\x00" + pem_key("PRIVATE KEY", 0).replace(b"\n", b"\x00" * 80))])))

    def test_writes_no_file_under_a_name_that_the_image_gives(self):
        nested = self.folder / "a" / "b"
        nested.mkdir(parents=True)

        with mock.patch.object(tempfile, "tempdir", str(nested)):
            self.scan(self.image([("../../escaped", b"x")]))

        self.assertEqual([], list(self.folder.rglob("escaped")))

    def test_takes_away_the_comment_that_makes_the_scanner_ignore_a_line(self):
        seen = []

        self.scan(self.image([("a", VALUE + b" # trufflehog:ignore")]), fake_scanner(seen=seen))

        self.assertNotIn(b"trufflehog:ignore", b"".join(seen))


class OwnRulesTest(ScanCase):
    def test_the_real_scanner_finds_a_made_up_value_for_each_rule_of_its_rules_file(self):
        found = shutil.which("trufflehog")
        self.assertIsNotNone(found, "No trufflehog on PATH. Run `mise install trufflehog`, then run the tests again.")
        token = "sk-" + "ant-api03-" + "".join(random.choices(string.ascii_letters, k=80))
        key = "AGE-SECRET-" + "KEY-1" + "".join(random.choices("QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L", k=58))

        findings = scan.scan(self.image([("a", token.encode()), ("b", key.encode())])[1], scan.scanner_process, found)

        self.assertLessEqual({"claude-token", "age-secret-key"}, {finding["rule"] for finding in findings})


def database(rest):
    return "jdbc:" + "postgresql://" + rest


class LocalDatabaseAddressTest(ScanCase):
    def given(self, content):
        seen = []
        data = content.encode() if isinstance(content, str) else content
        self.scan(self.image([("app/settings", data)]), fake_scanner(seen=seen))
        return b"".join(seen)

    def test_hides_a_plain_local_address_that_ends_its_line_or_string_from_the_database_rule(self):
        for rest in ("localhost", "127.0.0.1:5432", "localhost/app", "localhost:5432/app_db-1"):
            for end in ("", "\n", "\r\nnext", "\x00?x", "\x08\x00\x05", "\t\x00\x05", "\x0c\x01\x00"):
                with self.subTest(rest=rest, end=end):
                    self.assertNotIn(b"jdbc:", self.given("url: " + database(rest) + end))

    def test_shows_the_database_rule_an_address_that_another_byte_follows(self):
        for after in ("\u00e9?x", "\x0bx", "\x0cx", "\tx", "\t\tx", "\rx", "\x08x", "\x02\x00", "\x7f", " \n"):
            with self.subTest(after=after):
                self.assertIn(b"jdbc:", self.given(database("localhost/app") + after))

    def test_shows_the_database_rule_each_address_of_a_utf_16_text(self):
        for encoding in ("utf-16-le", "utf-16-be"):
            for text in (database("localhost/app"), database("localhost/app") + "\tx"):
                with self.subTest(encoding=encoding, text=text):
                    self.assertIn(b"jdbc:", self.given(text.encode(encoding)))

    def test_shows_the_database_rule_each_address_that_is_more_than_a_plain_local_one(self):
        more = ("localhost/", "localhost/a/b", "localhost/a?", "localhost:x", "localhost.example", "localhost@db", "127.0.0.2", "[::1]/a")
        after = ("localhost,db/a", "localhost/a x", 'localhost/a"', "localhost/a;x", "localhost/a}", "localhost/a\tx")
        for rest in (*more, *after):
            with self.subTest(rest=rest):
                self.assertIn(database(rest).encode(), self.given(database(rest) + "\n"))

    def test_keeps_a_database_finding_with_an_empty_or_missing_raw_value(self):
        for result in ({}, {"Raw": ""}, {"Raw": None}):
            with self.subTest(result=result):

                def run(command):
                    file = next(pathlib.Path(command[-1]).iterdir())
                    source = {"Filesystem": {"file": str(file), "line": 1}}
                    line = json.dumps({"SourceMetadata": {"Data": source}, "DetectorName": "JDBC", **result})
                    return 183, line, json.dumps(FINISHED)

                self.assertEqual(["JDBC"], [finding["rule"] for finding in self.scan(self.image([("app/settings", b"x")]), run)])


class StopsTest(ScanCase):
    def refused(self, run):
        with self.assertRaises(scan.ScanError) as raised:
            self.scan(self.image([("a", VALUE)]), run)
        self.assertNotIn(VALUE.decode(), str(raised.exception))
        return str(raised.exception)

    def test_stops_when_the_scanner_fails(self):
        self.assertIn("exit 2", self.refused(fake_scanner(exit_code=2)))

    def test_stops_when_the_scanner_reports_a_finding_and_prints_none(self):
        self.assertIn("exit 183", self.refused(lambda command: (183, "", "")))

    def test_stops_when_the_scanner_is_missing(self):
        def missing(command):
            raise FileNotFoundError(command[0])

        self.assertIn("did not run", self.refused(missing))

    def test_says_that_the_scanner_passed_its_time_limit(self):
        def slow(command):
            raise subprocess.TimeoutExpired(command, 3600)

        self.assertIn("time limit", self.refused(slow))

    def test_stops_when_the_scanner_says_that_it_skipped_or_could_not_read_a_file(self):
        for entry in (
            {"level": "info-5", "msg": "skipping file: extension is ignored"},
            {"level": "info-2", "msg": "non-critical error processing chunk"},
            {"level": "error", "msg": "error scanning file"},
        ):
            with self.subTest(entry["msg"]):
                self.assertIn(entry["msg"], self.refused(fake_scanner(log=[entry])))

    def test_names_the_file_that_the_scanner_says_it_skipped(self):
        def run(command):
            skipped = next(path for path in pathlib.Path(command[-1]).iterdir() if VALUE in path.read_bytes())
            return 0, "", json.dumps({"level": "info-2", "msg": "skipping file: size exceeds max allowed", "path": str(skipped)})

        self.assertIn("did not read layer 1: a:", self.refused(run))

    def test_stops_when_the_scanner_writes_no_log_that_it_can_read(self):
        self.assertIn("no log", self.refused(lambda command: (0, "", "a banner")))

    def test_asks_the_scanner_for_its_debug_log_to_fail_on_a_finding_and_to_use_the_own_rules(self):
        commands = []

        def run(command):
            commands.append(command)
            return 0, "", json.dumps(FINISHED)

        self.scan(self.image([("a", b"")]), run)

        for option in ("--log-level=5", "--fail", "--no-verification", "--config=" + scan.RULES):
            self.assertIn(option, commands[0])


if __name__ == "__main__":
    unittest.main()
