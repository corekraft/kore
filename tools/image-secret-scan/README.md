# Image secret scan

`cli.py` scans the file of a container image for secrets before the image is pushed. It uses the TruffleHog version that `.mise.toml` pins, and three rules of its own: an age secret key and a Claude token in [rules.yaml](rules.yaml), and a private key in PEM form in `scan.py`, because TruffleHog gives a rule of its own only 1000 bytes of text.

```
python3 -B cli.py --scanner <trufflehog> --out <file> [--accepted <file>] [--draft <new file>] [--known <name>] <name>=<image file>
```

`public_images.py --app <images folder> [--jib <folder>] [--other <folder>] --scanner <trufflehog> --out <file>` reads `images.json` and gives `cli.py` each public image whose file is in the folder for its builder, with the accepted file of the application. `--all <file>` holds the full list of a run that leaves images out, so that an accepted entry of such an image stays valid.

In `app-images.yml`, both build jobs run it before they upload the image files, and the `scan` job, which holds only `contents: read`, runs it again. The `sign` job pushes a public image file only with the sha256 that the `scan` job gave. In a public repository, the build jobs refuse an image that does not declare visibility `public`, before the build.

The reasons are in [ADR 0370: The image workflow reads each file of an image for secrets before the push](../../docs/domains/images/decisions/0370-the-image-workflow-reads-each-file-of-an-image-for-secrets-before-the-push.md).

The exit code is 0 when each image passes. It is 1 when there is a finding or a stop, also for an image argument that is not `name=file`. It is 2 when an option or an argument is missing or unknown.

On a pass it writes one line to `--out` for each image: the name and the sha256 of the image file. A finding shows the image, the place, the line and the rule, and never the value.

## What it reads

- Each layer of the image file, also a file that a later layer deletes.
- Each environment value and each label of the image, with its name, and the rest of the configuration: the command and the history.
- Each member of the image file that the manifest does not name, and the names of all its members.
- The content of each archive and packed stream: `zip`, `jar`, `tar`, `ar`, `gzip`, `xz`, `lzma`, `bzip2` and `zlib`.
- The names and link targets of each `tar` archive.

It also finds a private key that a file holds as base64 of its PEM text, as a kubeconfig and a Kubernetes Secret do.

It gives TruffleHog the printable text of each file, also the text that a file holds as UTF-16. So TruffleHog skips no file by its type. A `trufflehog:ignore` comment in a file does not turn a finding off.

It stops when it cannot read a file: an archive that is broken, cut off, locked, too large or too deep, data after the end of an archive or of a packed stream, bytes of a zip archive that no entry of its directory accounts for, a tar entry of an unknown type, two members of the image file with one name, a key that stands twice in the manifest or the configuration, a format that it cannot open (`zstd`, `7z`, `rar`, `lz4`, `lzip`, `lzop`, `compress`, `cab`, `squashfs`, `cpio`, `rpm`, `xar`, framed `snappy`, a git pack file), or a skip that TruffleHog logs.

## A local database address

A local JDBC address without parameters is no finding of the `JDBC` rule of TruffleHog. Its scheme is `jdbc:postgresql:` and its host is `localhost` or `127.0.0.1`. Then come an optional port and an optional `/name` of letters, digits, `_` and `-`. The address must end there, in the bytes of the file: at the end of the file, at a line end, at a NUL byte, or at the next entry of a Java class file. The scan changes `jdbc:` of such an address before TruffleHog reads it, so the other rules still read the address. Every other byte after it keeps the finding, for example a space, a tab, a quote or a letter that is not ASCII. So a user, a password, a parameter and another host stay a finding. So does an address that the file holds as base64 or as UTF-16.

## What it cannot find

- A secret with no known form, for example a password that a person chose.
- A secret that the image holds encrypted, or in an encoding that TruffleHog does not decode.
- A secret in a packed stream that has no marker at its start, such as `brotli`. A web asset that Brotli packed passes.
- A secret in a packed stream in the middle of a file of an unknown type.
- A secret in a compressed entry of a Java image file, such as `lib/modules` made with compression.
- A key in a binary form, such as DER.
- A key that a file holds in base64 that does not start at the `BEGIN` line of the key.

## A false finding

Run the scan on your computer, from a checkout of this repository:

```
mise exec python@3.13.5 -- python3 -B tools/image-secret-scan/cli.py --scanner "$(mise which trufflehog)" --out <file> --draft <new file> <name>=<image file>
```

It writes one entry for each finding to the new file, with an empty reason, and prints the name of that file. Write each reason: the scan refuses an empty one. The workflow never passes `--draft`.

Write an entry in `image-secret-scan-accepted.json` in the folder of the application:

```json
[{ "image": "service", "path": "app/a.jar!x/y.properties", "rule": "claude-token", "sha256": "<sha256 of that file>", "reason": "Why this is not a secret." }]
```

A new entry needs the yes of owner-main or of the lead of the images domain on the head that adds it. A changed file needs a new entry. An entry of an image of this run that matches nothing stops the run. No flag, input or variable turns the scan off.

## Tests

`mise exec python@3.13.5 -- python3 -B -m unittest discover -s tools/image-secret-scan`
