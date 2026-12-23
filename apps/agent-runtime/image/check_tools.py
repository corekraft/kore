import json
import subprocess
import sys
import tomllib


def pins(text):
    return tomllib.loads(text)["tools"]


def missing(pinned, listed):
    return [
        "%s %s" % (name, version)
        for name, version in sorted(pinned.items())
        if not any(entry.get("installed") and entry.get("version") == version for entry in listed.get(name, []))
    ]


def main():
    with open(sys.argv[1]) as file:
        pinned = pins(file.read())
    listed = subprocess.run(["mise", "ls", "--global", "--json"], capture_output=True, text=True, check=True)
    absent = missing(pinned, json.loads(listed.stdout))
    if absent:
        sys.exit(
            "The image does not hold these pinned tools: %s. Build it again with --build-arg KORE_COMMIT=<sha> of a "
            "commit whose .mise.toml pins them." % ", ".join(absent)
        )
    print("The image holds all %d pinned tools." % len(pinned))


if __name__ == "__main__":
    main()
