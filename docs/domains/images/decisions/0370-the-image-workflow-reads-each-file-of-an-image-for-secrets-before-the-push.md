---
status: accepted
summary: Before a public image is pushed, Kore reads each file of the image for secrets with its own reader and TruffleHog, and a file that it cannot read stops the push.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0370: The image workflow reads each file of an image for secrets before the push

Source: [The image workflow scans each public image for secrets before the push, and a finding stops the run](https://github.com/corekraft/kore/issues/8693)

Refines: [Security and quality scans](../../../decisions/0030-security-and-quality-scans.md)

## Context

Anybody can pull a public image. The plaintext scan of the image workflow reads only the files that git tracks. It does not read the image.

TruffleHog can scan a folder of files, but it does not read each file. It skips an executable file and a picture, and it logs nothing. It skips a file for its size, its depth or its time, and it ends with exit code 0.

[Image scanning uses Syft and Grype, audit first](0258-image-scanning-uses-syft-and-grype-audit-first.md) finds vulnerabilities. It does not find secrets.

## Decision

1. `tools/image-secret-scan` reads the file of each image before the push. It reads each layer, also a deleted file, and the configuration.
2. It opens each archive itself. It gives TruffleHog the printable text of each file, so TruffleHog skips no file for its type.
3. The push stops when the step cannot read a file. It also stops when TruffleHog is missing, fails or logs a skip.
4. TruffleHog has the version that `.mise.toml` pins. Kore adds rules for an age secret key, a Claude token and a private key in PEM form.
5. A finding passes only with a written entry. The entry names the image, the path, the rule and the sha256 of the file. A new entry needs the yes of owner-main or of the lead of the images domain. No flag turns the scan off. The scan refuses from its first run, with no stage that only reports. This is an exception to staged activation, because nobody can take back a secret in a public image.
6. The step sends no finding to the service of the secret to verify it.
7. The scan runs in its own job, with `contents: read`, no `id-token` and no right on the registry.
8. It also runs in each build job before the upload.
9. The sign job only compares the sha256 of each image file with the sha256 that the scan job gave.
10. In a public repository, the build jobs refuse an image that does not declare visibility `public`, before the build. Anybody can download the files of a run of a public repository. The refusal applies from the first run, with no flag and no stage that only reports. This is an exception to staged activation, because nobody can take back a published file.
11. The input `images` names the images that a run builds and pushes. The default is each image. A run cannot leave out the image that carries the plan, so no run skips its checks. The input needs no flag, because the default changes nothing.
12. A local JDBC address without parameters is no finding, because it holds no secret. The `JDBC` rule of TruffleHog does not read it. The host is `localhost` or `127.0.0.1`, and a port and a database name can follow. Then the line or the string ends. The other rules still read the address. No entry is necessary for it.

## Consequences

- An image with a packed format that the step knows and cannot open is not published. The image must drop the file, or the step must learn the format.
- A secret with no known form passes. An encrypted secret and a key in binary form also pass.
- A key that a file holds in base64 passes when the base64 does not start at the `BEGIN` line of the key.
- The step does not find a packed stream in the middle of a file of an unknown type.
- The step does not open a Brotli stream, because it has no marker. A web asset that Brotli packed passes.
- The step does not open a compressed entry of a Java image file, such as `lib/modules` made with compression.
- The secret scan of the writer image of agent-runtime uses Trivy and a list of paths. This record changes nothing there.
