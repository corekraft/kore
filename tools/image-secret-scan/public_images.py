import argparse
import json
import os
import sys

import cli

ACCEPTED = "image-secret-scan-accepted.json"


def listed(path):
    with open(path) as file:
        entries = json.load(file)
    if not isinstance(entries, list):
        raise ValueError("%s holds no list" % path)
    return entries


def selected(entries, folders):
    for entry in entries:
        folder = folders["jib" if entry.get("builder") == "jib" else "other"]
        if entry.get("visibility") == "public" and folder:
            yield "%s=%s" % (entry["name"], os.path.join(folder, entry["name"] + ".tar"))


def main(argv, command=cli.main):
    parser = argparse.ArgumentParser(prog="public_images.py")
    parser.add_argument("--app", required=True)
    parser.add_argument("--all")
    parser.add_argument("--jib")
    parser.add_argument("--other")
    parser.add_argument("--scanner", required=True)
    parser.add_argument("--out", required=True)
    options = parser.parse_args(argv)
    try:
        entries = listed(os.path.join(options.app, "images.json"))
        every = listed(options.all) if options.all and os.path.exists(options.all) else entries
        images = list(selected(entries, {"jib": options.jib, "other": options.other}))
        known = [part for entry in every for part in ("--known", entry["name"])]
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        print(
            "image secret scan: images.json in %s cannot be read as a list of images with a name each, so nothing is scanned. Fix images.json, then rerun the workflow." % options.app,
            file=sys.stderr,
        )
        return 1
    if not images:
        with open(options.out, "w"):
            print("image secret scan: there is no public image here, so there is nothing to scan.")
        return 0
    accepted = os.path.join(options.app, ACCEPTED)
    return command(["--scanner", options.scanner, "--out", options.out, "--accepted", accepted, *known, *images])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
