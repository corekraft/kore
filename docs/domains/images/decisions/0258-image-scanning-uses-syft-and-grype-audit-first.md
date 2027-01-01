---
status: proposed
summary: Kore builds an image SBOM with Syft and finds image vulnerabilities with Grype, audit first, with no scan tool in the kore CLI.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0258: Image scanning uses Syft and Grype, audit first

Source: [`infra/plans/19-capability-tiers.md` § Tier 6 queue](../../../../infra/plans/19-capability-tiers.md#tier-6-queue-ship-an-app-extensions-score-26)

Refines: [Security and quality scans](../../../decisions/0030-security-and-quality-scans.md)

Refined by: [An image scan ignore entry names the image it is for](0491-an-image-scan-ignore-entry-names-the-image-it-is-for.md), [The release job scans each image it builds in audit mode, and its report stays private](0499-the-release-job-scans-each-image-it-builds-in-audit-mode-and-its-report-stays-private.md).

## Context

[Security and quality scans](../../../decisions/0030-security-and-quality-scans.md) scans the repository and not the container images. That ADR says an image scan needs image pulls. Kore now needs image scanning, and it needs one tool to own the image findings.

The ticket [Compare osv-scanner with Grype for image scanning and write the image SBOM and scanning ADR](https://github.com/corekraft/kore/issues/1152) asked one question. Can osv-scanner, pinned at 2.7.0, scan images well enough to replace Grype? If it can, Kore adopts Syft alone, and one vulnerability database owns every image finding.

Kore has two image series:

- **The Kore-built series.** Four Dockerfiles build these images: `apps/reference`, `images/backstage`, `images/canary-prober` and `images/kore-backup`.
- **The mirrored upstream series.** It holds the 52 approved images in `infra/catalog/approved-images.yaml`. The record lists 17 of them as signed and 35 as unsigned. It also holds the 4 seeds in `infra/catalog/seeds.yaml`. The record lists 2 seeds as signed and 2 as unsigned.

### The comparison

The comparison ran once, on 2026-12-12, on one Kore-built image and one mirrored image. No repository file changed for it.

- **Tools:** osv-scanner 2.7.0, pinned in `.mise.toml`. Syft 1.57.2 and Grype 0.122.1, installed for the run only.
- **Kore-built image:** `docker build -t kore-scan/reference:issue-1152 apps/reference`. It has an Alpine 3.24 base and 166 SBOM packages: 145 npm and 19 apk.
- **Mirrored image:** `registry:3.1.2`, pulled by digest from the seed list. It has 122 SBOM packages, and 121 of them are visible to osv-scanner's image mode.
- **Commands:** `syft docker:<image> -o spdx-json=<file> -o cyclonedx-json=<file>`, then `grype docker:<image> -o json`, then `grype sbom:<spdx file> -o json`. For osv-scanner: `osv-scanner scan image --all-packages <image>`, then `osv-scanner scan source --all-packages -L <spdx file>`.

Results count unique vulnerability IDs. The comparison strips the Alpine `ALPINE-` prefix first.

| Image | Grype | osv-scanner, image mode | osv-scanner, Syft SBOM |
|---|---|---|---|
| Kore-built `apps/reference` | 77 IDs, 95 matches | 14 IDs, all also in Grype's set | 47 IDs, all also in Grype's set |
| Mirrored `registry:3.1.2` | 43 IDs | 55 IDs: 40 shared, 3 only in Grype, 15 only in osv-scanner | 43 IDs: 28 shared, 15 only in Grype, 15 only in osv-scanner |

Two observations drive the choice. In image mode, osv-scanner read only the 19 apk packages of the Kore-built image. It reported no npm package, though Syft found 145. Grype matched the `node` binary 15 times on that image, and osv-scanner had no match for it in any mode.

## Decision

Kore uses Syft and Grype for container images. osv-scanner keeps its scope in [Security and quality scans](../../../decisions/0030-security-and-quality-scans.md), which is the npm lockfiles.

1. Syft builds the SBOM of each image, in SPDX JSON and CycloneDX JSON.
2. Grype finds the image vulnerabilities, from the image and from its Syft SBOM.
3. osv-scanner does not scan images. It keeps the npm lockfiles that [Security and quality scans](../../../decisions/0030-security-and-quality-scans.md) names.
4. osv-scanner cannot replace Grype for images. It misses the npm packages and the `node` binary in image mode.
   Grype is not a superset either. On the mirrored image, osv-scanner finds 15 Go-module advisories that Grype does not match. The residual risk section records this gap.
5. Both image series start in audit mode. The first image report lists findings and fails no build. No scan blocks a build yet. A later decision moves a scan to enforce, under the audit-before-enforce rule in [AGENTS.md](../../../../AGENTS.md).
6. Each ignore entry has a reason and an expiry date. Grype's ignore rules take a reason and no expiry. An `expires` key loads without error and changes no match. A Kore check therefore reads each image ignore entry and fails an entry whose expiry date has passed.
7. No scan tool becomes a dependency of the kore CLI. Syft, Grype and osv-scanner run as pinned mise tools.
8. Pin Syft and Grype to exact versions in mise, as [Security and quality scans](../../../decisions/0030-security-and-quality-scans.md) requires.

### Licence and flag facts

Kore checked the facts below against each project's repository and documentation on 2026-12-12.

- **Licences:** Syft is [Apache-2.0](https://github.com/anchore/syft), Grype is [Apache-2.0](https://github.com/anchore/grype), and osv-scanner is [Apache-2.0](https://github.com/google/osv-scanner). None adds a licence that needs review.
- **Grype exit code:** `--fail-on <severity>` sets exit code 2. Without it, Grype exited 0 on the Kore-built image with 95 findings. The audit run passes no `--fail-on`.
- **Grype ignore rules:** they accept a `reason` and no expiry, as `grype config` at v0.122.1 shows.
- **osv-scanner ignore rules:** `IgnoredVulns` accepts a `reason` and an optional `ignoreUntil`, as its [configuration documentation](https://github.com/google/osv-scanner/blob/v2.7.0/docs/configuration.md) shows.
- **osv-scanner JSON:** it lists only vulnerable packages. The `--all-packages` option lists every package.
- **Syft output:** it writes `spdx-json` and `cyclonedx-json`, as its [README](https://github.com/anchore/syft/blob/v1.57.2/README.md) shows.

## Consequences

- Image findings come from one vulnerability matcher, Grype. Its ignore entries need a reason and an expiry, and a Kore check enforces the expiry.
- Two image series stay separate in the audit: the four Kore-built images and the 52 approved images with 4 seeds.
- Syft and Grype join the pinned tools. The kore CLI gains no dependency.
- No image build fails on a scan result yet.
- osv-scanner keeps its npm lockfile scope, and nothing changes there.

### Residual risk

- **The Go-module gap.** On the mirrored image `registry:3.1.2`, osv-scanner finds 15 Go-module advisories that Grype does not match. Image scanning does not see these until a later decision closes the gap.
- **Sample size.** The comparison covers one Kore-built image, `apps/reference`, and one mirrored image, `registry:3.1.2`. It does not cover `images/backstage`, `images/canary-prober`, `images/kore-backup` (distroless), or the other mirrored images. The choice rests on these two images. A later scan of the other images can change it.

### Refinement of the image rule

[Security and quality scans](../../../decisions/0030-security-and-quality-scans.md) says container images are not scanned. This decision refines that rule. Kore scans images in audit mode, with Syft and Grype. No build fails on a result yet. The rest of that ADR stands.

## Addendum, 2026-12-12: warn mode and the SBOM predicate type

Source: [Record policy-controller attestation support and the SBOM predicate type as an addendum to the scanning ADR](https://github.com/corekraft/kore/issues/1155).

The pinned Policy Controller is v0.13.1, built on cosign v2.5.0 ([go.mod](https://github.com/sigstore/policy-controller/blob/v0.13.1/go.mod)). The repo pins its image by digest in [`infra/catalog/versions.yaml`](../../../../infra/catalog/versions.yaml). The points below come from the upstream docs and source at those tags. This addendum runs no cluster, so it does not prove the admission outcome.

### Warn mode works for an attestation policy

A ClusterImagePolicy with `mode: warn` admits an image and warns. The [API reference at v0.13.1](https://github.com/sigstore/policy-controller/blob/v0.13.1/docs/api-types/index.md) defines it as "warn - allow but warn". The mode sits on the policy, not on an authority, so a policy whose authority lists `attestations` takes it too.

The webhook applies the mode to attestation failures. In [`pkg/webhook/validator.go`](https://github.com/sigstore/policy-controller/blob/v0.13.1/pkg/webhook/validator.go), an authority's error becomes a warning when `cip.Mode == "warn"`. That covers a missing attestation and a failing attestation policy. The same file's `errorsToFieldErrors` keeps warnings apart from errors, and only errors deny an image.

Two limits follow from the code:

- The mode covers the whole policy. A warn-mode policy cannot also enforce a signature. The enforcing check needs its own policy.
- A plain error, such as one from a cancelled context, is not a finding. It still denies.

The repo already uses this shape. [`application-images.yaml`](../../../../infra/charts/image-policy/templates/application-images.yaml) renders `kore-app-attestations-<service>` with `mode: warn`, behind the `app-image-trust` flag. This ADR records no live run of that policy.

### The predicate type to require

Require `https://spdx.dev/Document`. The policy must write the URI, not the short name.

- Cosign maps the short names `spdx` and `spdxjson` to that URI ([`predicate.go` at v2.5.0](https://github.com/sigstore/cosign/blob/v2.5.0/cmd/cosign/cli/options/predicate.go)). Its attestation code reads the SPDX statement under that type ([`attestation.go` at v2.5.0](https://github.com/sigstore/cosign/blob/v2.5.0/pkg/policy/attestation.go)).
- The URI is the constant `PredicateSPDX` in [in-toto-golang v0.9.0](https://github.com/in-toto/in-toto-golang/blob/v0.9.0/in_toto/attestations.go).
- The validator flags the short name `spdxjson` with a warning, and it asks for the RFC 3986 form instead ([`clusterimagepolicy_validation.go` at v0.13.1](https://github.com/sigstore/policy-controller/blob/v0.13.1/pkg/apis/policy/v1beta1/clusterimagepolicy_validation.go)). The upstream SPDX example still uses the short name in its policy ([example](https://github.com/sigstore/policy-controller/blob/v0.13.1/examples/policies/custom-key-attestation-sbom-spdxjson.yaml)). This ADR does not follow that example.

### The SBOM format Syft makes

Syft writes this predicate's document with `syft <image> -o spdx-json=<file>` ([README at v1.57.2](https://github.com/anchore/syft/blob/v1.57.2/README.md)). The default `spdx-json` version is SPDX 2.3 ([`spdxutil/versions.go`](https://github.com/anchore/syft/blob/v1.57.2/syft/format/internal/spdxutil/versions.go)). The predicate is that SPDX document.

Syft's `cyclonedx-json` output defaults to CycloneDX 1.7 ([`cyclonedxutil/versions.go`](https://github.com/anchore/syft/blob/v1.57.2/syft/format/internal/cyclonedxutil/versions.go)). Its predicate type is `https://cyclonedx.org/bom`. This addendum names only the SPDX predicate, for the warn-mode policy.

### Effect on the follow-up

Warn mode works, so nothing replaces it. The follow-up [Add a warn-mode SBOM attestation policy for Kore-built images behind its own flag](https://github.com/corekraft/kore/issues/1156) keeps its design and changes in four ways:

- It is a ClusterImagePolicy of its own, with `mode: warn`. It is separate from any policy that enforces a signature.
- It requires the predicate type `https://spdx.dev/Document`, from Syft's SPDX 2.3 JSON.
- It reports findings as warnings and blocks no image. This matches the audit-first rule in this ADR.
- Its flag stays separate. Turning it on is the owner-approved step after a recorded live outcome, as the issue states. [Run the warn-mode attestation policy live once and record the outcome](https://github.com/corekraft/kore/issues/1157) tracks that outcome.
