import argparse
import hashlib
import json
import sys

import accepted
import scan
from archives import ScanError


def sha256_of(path):
    with open(path, "rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def named(argument):
    name, separator, path = argument.partition("=")
    if not (name and separator and path):
        raise ScanError("\"%s\" names no image file. Give each image as name=file." % argument)
    return name, path


def write_draft(path, findings):
    try:
        with open(path, "x") as file:
            json.dump(accepted.draft(findings), file, indent=2)
    except OSError as error:
        print("image secret scan: %s. No draft is written. Give --draft a new file in a folder that exists." % error, file=sys.stderr)
        return
    print("image secret scan: draft entries are in %s" % path)


def main(argv, run=scan.scanner_process):
    parser = argparse.ArgumentParser(prog="cli.py")
    parser.add_argument("--scanner", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--accepted")
    parser.add_argument("--draft")
    parser.add_argument("--known", action="append", default=[])
    parser.add_argument("images", nargs="+", metavar="name=file")
    options = parser.parse_args(argv)
    try:
        images = [named(argument) for argument in options.images]
        entries = accepted.load(options.accepted, set(options.known) | {name for name, _ in images})
        digests, left, used = [], [], []
        for name, path in images:
            digest = sha256_of(path)
            findings = scan.scan(path, run, options.scanner)
            open_findings, matched = accepted.apply(entries, name, findings)
            left.extend({"image": name, **finding} for finding in open_findings)
            used.extend(matched)
            digests.append("%s %s\n" % (name, digest))
    except ScanError as error:
        print("image secret scan: %s" % error, file=sys.stderr)
        return 1
    except OSError as error:
        print(
            "image secret scan: %s. Nothing is pushed. Check that each image file and the folder of --out exist and that "
            "the disk has space, then rerun the workflow." % error,
            file=sys.stderr,
        )
        return 1
    for entry in used:
        print("accepted: %s: %s: %s: %s" % (entry["image"], entry["path"], entry["rule"], entry["reason"]))
    for finding in left:
        print("%(image)s: %(place)s:%(line)d: %(rule)s" % finding)
    if left:
        print(
            "image secret scan: %d finding(s), so nothing is pushed. Take each secret out of the image and change its value. "
            "For a false finding, run cli.py on your computer with --draft <new file>, write the reason of the entry, add "
            "it to image-secret-scan-accepted.json and get a yes on the head. tools/image-secret-scan/README.md gives the "
            "command." % len(left),
            file=sys.stderr,
        )
        if options.draft:
            write_draft(options.draft, left)
        return 1
    with open(options.out, "w") as file:
        file.writelines(digests)
    print("image secret scan: %d image file(s), no finding." % len(digests))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
