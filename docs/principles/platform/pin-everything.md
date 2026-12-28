# Pin everything

Each input that Kore builds or runs has an exact version, and Kore keeps a
record of that version. An input is a tool, a dependency, a chart, an image, a provider,
a policy bundle, a platform version or a configuration.

An exact version is a digest, a commit SHA or a release number that does not
change. A version range, a tag such as `latest` or a floating alias is not an
exact version.

A record names the input, its exact version and its source. A commit, a lock
file, a catalog entry, a signed attestation or the version history of a Kore
API can be the record. From the records, a person or an agent can find which
version of each input ran at a given time.

Configuration has a version too. An app packages its configuration with its
release, and Kore keeps each version. A secret has a version too. Its record holds
a reference to the secret and never the plaintext value
([Secrets live only in the secrets store](secrets-live-in-the-store.md)).

After mutual trust, an app release that a Kore API accepts carries the record
of its inputs. The release has a signature and an attestation that lists the
dependencies of the image. Kore keeps that record with the release.

An upgrade is a change to a record. The change includes its compatibility
evidence.

An input that cannot have an exact version needs a decision record. The
decision says why, how to find the version that ran, and when to examine the
exception again.

Recorded exceptions:
[The VM roles of kore-vps take the floating Debian 13 cloud image](../../domains/host-node/decisions/0251-the-vm-roles-of-kore-vps-take-the-floating-debian-13-cloud-image.md).
[The release job blocks an image with a fixable Critical or High finding after a clean audit window](../../domains/images/decisions/0389-the-release-job-blocks-an-image-with-a-fixable-critical-or-high-finding-after-a-clean-audit-window.md).
[The placeholder digest of grants in the local image lock stays, and local up deploys only the built digest it builds](../../domains/images/decisions/0443-the-placeholder-digest-of-grants-in-the-local-image-lock-stays-and-local-up-deploys-only-the-built-digest.md).

Part of the [Platform principles](README.md).
