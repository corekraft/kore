import os
import re
import sys

CLAUDE_CODE = re.compile(
    r"(^|/)@anthropic-ai/claude|(^|/)claude(\.exe)?$|(^|/)\.claude(\.json$|/|$)|(^|/)share/claude/"
)
NOT_FILES = ("proc", "sys", "dev")
SHOWN = 20


def unreadable(failure):
    sys.exit(
        "Cannot read %s to look for Claude Code: %s. Run this step as user 0, then build the image again."
        % (failure.filename, failure.strerror)
    )


def found(root):
    for folder, folders, files in os.walk(root, onerror=unreadable):
        if folder == root:
            folders[:] = [name for name in folders if name not in NOT_FILES]
        for name in folders + files:
            path = os.path.relpath(os.path.join(folder, name), root)
            if CLAUDE_CODE.search(path):
                yield path


def main():
    paths = sorted(found(sys.argv[1]))
    if paths:
        sys.exit(
            "The image holds Claude Code, in these paths (at most %d): %s. Kore publishes no image that holds Claude "
            "Code. Remove the install or the file from the build, then build the image again."
            % (SHOWN, ", ".join(paths[:SHOWN]))
        )


if __name__ == "__main__":
    main()
