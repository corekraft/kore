import base64
import hashlib
import json
import os
import re
import subprocess
import tempfile

import image_file
from archives import ScanError

BATCH_BYTES = 512 * 1024**2
TEXT_LINES = 1024
TEXT_HEAD = b"scan\n" * TEXT_LINES
PRINTABLE = bytes(byte if 32 <= byte < 127 or byte in b"\t\n\r" else 10 for byte in range(256))
WIDE = (re.compile(rb"(?:[\x20-\x7e]\x00){8,}"), re.compile(rb"(?:\x00[\x20-\x7e]){8,}"))
GAP = rb"""(?:\s|\\+[rnt"']|["'+,])*"""
PEM = re.compile(
    rb"-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY[A-Z ]{0,40}-----" + GAP
    + rb"(?:[A-Za-z0-9-]{1,40}:[^\r\n\\]{0,200}(?:\r?\n|\\+[rn])" + GAP + rb")*"
    + rb"""[A-Za-z0-9+/]{40}(?:[A-Za-z0-9+/=\s"',]|\\+[rnt"'])*-----END [A-Z0-9 ]{0,40}PRIVATE KEY"""
)
WRAPPED = re.compile(rb"LS0tLS1CRUdJTi(?:[A-Za-z0-9+/\s]|\\+[rn])*")
BREAKS = re.compile(rb"\s|\\+[rn]")
ADDRESS_END = rb"(?:\Z|\x00|\r?\n|[\x01\x03-\x0c\x0f-\x14][\x00-\x08])"
PLAIN_LOCAL_DATABASE = re.compile(
    rb"jdbc:(?=postgresql://(?:localhost|127\.0\.0\.1)(?::[0-9]+)?(?:/[A-Za-z0-9_-]+)?" + ADDRESS_END + rb")"
)
FOUND = 183
RULES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "rules.yaml")


def view(data):
    wide = [match.replace(b"\x00", b"") for pattern in WIDE for match in pattern.findall(data)]
    text = b"\n".join([PLAIN_LOCAL_DATABASE.sub(b"jdbc_", data).translate(PRINTABLE), *wide])
    return TEXT_HEAD + text.replace(b"trufflehog:ignore", b"trufflehog_ignore")


def refuse_a_skip(log, pending):
    read = False
    for line in log.splitlines():
        try:
            entry = json.loads(line)
            level, message = entry.get("level", ""), entry.get("msg", "")
        except (ValueError, AttributeError):
            continue
        read = True
        if level.startswith("error") or "skipping file" in message or message.startswith("non-critical error"):
            places = [source["place"] for name, source in pending.items() if name in line]
            raise ScanError(
                "The scanner did not read %s: it logged \"%s\", so nothing is pushed. Take that file out of the image, or "
                "ask the images lead to teach tools/image-secret-scan to read it."
                % (", ".join(places) or "one of %d files of the image" % len(pending), message)
            )
    if not read:
        raise ScanError(
            "The scanner wrote no log that the step can read, so a skipped file would not show, and nothing is pushed. "
            "Check the version of the scanner in .mise.toml."
        )


def private_keys(text):
    for match in PEM.finditer(text):
        yield match.start()
    for match in WRAPPED.finditer(text):
        packed = BREAKS.sub(b"", match.group())
        if PEM.search(base64.b64decode(packed[: len(packed) // 4 * 4])):
            yield match.start()


class Batch:
    def __init__(self, folder, run, scanner, options):
        self.folder = folder
        self.run = run
        self.scanner = scanner
        self.options = options
        self.pending = {}
        self.size = 0
        self.number = 0
        self.findings = []

    def add(self, place, path, data):
        self.number += 1
        name = os.path.join(self.folder, "%d.scan" % self.number)
        text = view(data)
        with open(name, "wb") as file:
            file.write(text)
        source = {"place": place, "path": path, "sha256": hashlib.sha256(data).hexdigest()}
        self.pending[name] = source
        for start in private_keys(text):
            self.keep({**source, "line": text.count(b"\n", 0, start) - TEXT_LINES + 1, "rule": "pem-private-key"})
        self.size += len(data)
        if self.size >= BATCH_BYTES:
            self.flush()

    def keep(self, finding):
        if finding not in self.findings:
            self.findings.append(finding)

    def flush(self):
        if not self.pending:
            return
        command = [
            self.scanner,
            "filesystem",
            "--json",
            "--fail",
            "--no-update",
            "--no-verification",
            "--no-color",
            "--log-level=5",
            "--results=verified,unknown,unverified",
            "--archive-timeout=10m",
            *self.options,
            self.folder,
        ]
        try:
            code, out, log = self.run(command)
        except subprocess.TimeoutExpired:
            raise ScanError(
                "The scanner passed its time limit, so nothing is pushed. Make the image smaller, or ask the images lead to "
                "raise the limit in tools/image-secret-scan."
            ) from None
        except (OSError, subprocess.SubprocessError) as error:
            raise ScanError(
                "The scanner %s did not run (%s), so nothing is pushed. Check the step that installs it, then rerun the "
                "workflow." % (self.scanner, type(error).__name__)
            ) from None
        results = list(self.parse(out))
        if code != 0 and not (code == FOUND and results):
            raise ScanError(
                "The scanner failed with exit %d, so nothing is pushed. Its output is not printed, because it can hold "
                "a value. Rerun the workflow." % code
            )
        refuse_a_skip(log, self.pending)
        for finding in results:
            self.keep(finding)
        for name in self.pending:
            os.remove(name)
        self.pending = {}
        self.size = 0

    def parse(self, out):
        for line in out.splitlines():
            if not line.strip():
                continue
            try:
                result = json.loads(line)
                meta = result["SourceMetadata"]["Data"]["Filesystem"]
                source = self.pending[meta["file"]]
                custom = (result.get("ExtraData") or {}).get("name")
                rule = custom if result["DetectorName"] == "CustomRegex" and custom else result["DetectorName"]
            except (ValueError, KeyError, TypeError):
                raise ScanError(
                    "The scanner printed a result that names no file of this scan, so the scan cannot be trusted and "
                    "nothing is pushed. Check the version of the scanner in .mise.toml."
                ) from None
            yield {**source, "line": max(meta.get("line", 1) - TEXT_LINES, 1), "rule": rule}


def scanner_process(command):
    done = subprocess.run(command, capture_output=True, timeout=1200)
    return done.returncode, done.stdout.decode(errors="replace"), done.stderr.decode(errors="replace")


def scan(path, run, scanner, options=("--config=" + RULES,)):
    with tempfile.TemporaryDirectory() as folder:
        batch = Batch(folder, run, scanner, options)
        for place, name, data in image_file.files(path):
            batch.add(place, name, data)
        batch.flush()
        return batch.findings
