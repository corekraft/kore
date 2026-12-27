import json
import os

from archives import ScanError

FIELDS = ("image", "path", "rule", "sha256", "reason")


def load(path, known):
    if not path or not os.path.exists(path):
        return []
    try:
        with open(path) as file:
            entries = json.load(file)
    except ValueError:
        entries = None
    if not isinstance(entries, list):
        raise ScanError("%s is not a JSON list of entries, so nothing is pushed. Write it as a list, or remove it." % path)
    for entry in entries:
        if (
            not isinstance(entry, dict)
            or sorted(entry) != sorted(FIELDS)
            or not all(isinstance(entry[field], str) and entry[field].strip() for field in FIELDS)
            or entry["image"] not in known
        ):
            raise ScanError(
                "An entry of %s is not valid: %s. Give each entry exactly %s, each a text that is not empty, with an "
                "image of images.json (%s)." % (path, json.dumps(entry), ", ".join(FIELDS), ", ".join(sorted(known)))
            )
    return entries


def draft(findings):
    entries = []
    for finding in findings:
        drafted = {**{field: finding[field] for field in FIELDS if field != "reason"}, "reason": ""}
        if drafted not in entries:
            entries.append(drafted)
    return entries


def covers(entry, image, finding):
    return (entry["image"], entry["path"], entry["rule"], entry["sha256"]) == (
        image,
        finding["path"],
        finding["rule"],
        finding["sha256"],
    )


def apply(entries, image, findings):
    used = [entry for entry in entries if any(covers(entry, image, finding) for finding in findings)]
    for entry in entries:
        if entry["image"] == image and entry not in used:
            raise ScanError(
                "The accepted entry for %s, %s, %s matches nothing, so nothing is pushed. Remove it, or give it the "
                "sha256 of the file as it is now, after a new yes on the head." % (image, entry["path"], entry["rule"])
            )
    left = [finding for finding in findings if not any(covers(entry, image, finding) for entry in entries)]
    return left, used
