---
status: active
summary: Images: supply and trust holds the registry, the signed candidate that deploys by digest, the release image lock and platform mirror, and image admission by the signer that made the digest; it owns no Gatekeeper engine, no environment overlay and no release workflow.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/images/**",
    "tools/kore/src/images/**",
    "tools/image-secret-scan/**",
    "tools/kore/src/platform/golden-path-pull-secrets.ts",
    "tools/kore/src/platform/golden-path-pull-secrets.spec.ts",
    "tools/kore/src/cli/commands-images*",
    "tools/kore/integration/images/local-*",
    "tools/kore/integration/images/registry-*",
    "tools/kore/integration/images/approved-images-*",
    "tools/kore/integration/images/cosign-*",
    "tools/kore/integration/images/image-lock*",
    "tools/kore/integration/images/managed-lock*",
    "tools/*/integration/contracts/images/**",
    "infra/catalog/images.lock.json",
    "infra/catalog/seeds.yaml",
    "infra/catalog/approved-images.yaml",
    "infra/catalog/schemas/approved-images.schema.json",
    "infra/charts/oci-registry/**",
    "infra/charts/image-policy/**",
  ]
---

# Images: supply and trust

An app or platform image reaches a cluster in one way: release automation builds
it, signs its digest, records it, and the cluster admits it by that digest and
that signer. Images is the domain that makes this path and holds the registry
it runs through. It is one of the 16 domains of the [Product Lanes Plan](../../../infra/plans/18-product-lanes.md)'s map, so it has a lane;
the [context map](../context-map.md#domain-products) gives it the items
#1565, #1567, #1568 and #1661.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

Challenger sign-off: pending

## What it offers

Each offer below that an accepted ADR decides is a capability in
[CAPABILITIES.md](CAPABILITIES.md), named by its id there. Capability ids are
assigned in that file, not here.

- **Signed candidates from release automation.** Only protected release
  automation signs a platform image, and the cluster admits only a
  digest-qualified image that signature covers
  ([Trust images by release-automation signature, not by registry](decisions/0005-release-automation-signed-image-trust.md#decision);
  [Require digest-pinned images and read the smoke token from the cluster](decisions/0073-digest-required-admission.md#decision)).
- **Local signing and delivery by digest.** On the local cluster, `kore` pushes
  the candidate, reads its manifest digest and signs that digest with a local key
  that stays in the cluster; the local cluster admits it by digest
  ([Deliver locally signed images by digest into the local cluster](decisions/0015-local-signed-image-delivery.md#decision)). On
  k3d, images are published through the node's containerd client
  ([Publish to the registry on k3d through the node's containerd client](decisions/0083-k3d-publishes-through-the-node-containerd-client.md#decision)),
  the nodes trust the registry CA through a mounted directory
  ([Trust the registry CA on k3d through a mounted CA directory](decisions/0084-k3d-registry-trust-through-a-mounted-ca-directory.md#decision)),
  and the local registry is reached by name
  ([The local registry is reached by name, and its port-forward is retired](decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md#decision)).
  Cosign reads the pinned kubeconfig from a file descriptor
  ([Cosign reads the pinned kubeconfig from a file descriptor](decisions/0087-cosign-reads-the-pinned-kubeconfig-from-a-file-descriptor.md#decision)).
- **One registry per environment.** One `registry.address` per environment is
  the only place the registry location is written, and every image reference
  derives from it ([The registry address is a per-environment platform variable](decisions/0031-registry-address-platform-variable.md#decision)).
  The registry is served over TLS that every client verifies
  ([Serve the internal registry over TLS and verify it everywhere](decisions/0058-registry-transport-tls.md#decision)), with
  separate push and read-only identities that kore generates and streams as
  Secrets ([Authenticate and authorize the internal registry with a proxy sidecar](decisions/0034-registry-authentication-and-authorization.md#decision)).
  A managed registry is reached through a forward over the tailnet
  ([The controller reaches a managed registry through a forward over the tailnet](decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md#decision)).
  Its credentials rotate through an ordered, resumable command
  ([Rotate the registry credentials with an ordered, resumable command](decisions/0055-registry-credential-rotation.md#decision)).
- **The platform image mirror and the release image lock.** A tag-gated release
  job copies each approved platform image by digest into the mirror, verifies
  its recorded upstream provenance and signs the mirrored digest, and the release
  attaches the image lock `infra/catalog/images.lock.json`
  ([Platform image mirror](decisions/0033-platform-image-mirror.md#decision);
  [Managed platform images from the mirror](decisions/0044-managed-platform-images-from-the-mirror.md#decision)).
  The approved list is two files: the bootstrap seeds in `seeds.yaml`, and
  every other platform image in `approved-images.yaml`
  ([Platform image mirror](decisions/0033-platform-image-mirror.md#refinement-every-platform-image-is-digest-pinned-and-approved)).
- **The seed manifest** of images that run before the verifier can
  ([The seed manifest](decisions/0026-seed-manifest.md#decision)).
- **Platform image inventory** before the admission gate opens
  ([Inventory running platform images before the gate opens](decisions/0056-platform-image-inventory.md#decision)).
- **Image admission by trust authority.** Each environment declares one image
  trust authority, which renders the cluster image policy
  ([The image trust authority](decisions/0028-image-trust-authority.md#decision)). An
  application namespace is enrolled in image admission warn first, then enforce
  ([Application namespace image admission](decisions/0032-application-namespace-image-admission.md#decision)).
  A namespace that git delivers is enrolled by the component that creates it
  ([Namespaces delivered from git are enrolled in image admission by their creator](decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md#decision)).

Filed, but not yet an accepted offer. Each is a filed item in the domain's lane,
not yet built, and none is listed above:

- #1565, the platform workflow that builds, evaluates, signs and attests an
  app's images (shape `dev-tooling`).
- #1567, the proof that the platform workflow's identity signs at a SHA, on a
  throwaway repository (shape `live-proof`, ready for a human).
- #1568, a trust list that accepts exact SHA subjects, and an image policy that
  verifies attestations, behind a flag (shape `impl`).
- #1661, a copy of every image a record names into the vps registry, made from
  the controller, so the vps registry is refilled by digest (shape `impl`).

The first three rest on [App images are trusted by the platform workflow's identity and three attestations](decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md),
which the owner accepted on #2618 (2026-12-02). [an application image is bound to its record by one enforce policy per record over its release digests](decisions/0185-an-application-image-is-bound-to-its-record-by-one-enforce-policy-per-record-over-its-release-digests.md),
also `proposed`, binds an application image to its record by one enforce policy
per record. Neither is cited as an invariant here. See the open questions.

## What it does not offer

- **An image signed by anyone but protected release automation.** A developer,
  a pull-request workflow, an ordinary build job, a cluster workload or the
  registry itself is not an admitted signer
  ([Trust images by release-automation signature, not by registry](decisions/0005-release-automation-signed-image-trust.md#decision)).
- **A local signature admitted outside the local cluster.** The local key signs
  for the local cluster only ([Deliver locally signed images by digest into the local cluster](decisions/0015-local-signed-image-delivery.md#decision)).
- **A deploy by tag.** Images are deployed by signed digest, never by tag, and a
  local build never alters the release lock ([Platform principles](../../principles/platform/README.md),
  Deploy often from one trusted release; audited by `image-digest`).
- **A skip of image-admission enrollment.** Mandatory enrollment has no flag to
  skip it ([Application namespace image admission](decisions/0032-application-namespace-image-admission.md#decision)).
- **A runtime pull of an unpinned upstream image.** Every image is pinned to an
  exact version and digest ([Platform principles](../../principles/platform/README.md), Pin
  everything).
- **The Gatekeeper engine, the constraint promotion procedure and the admission
  gate.** These are Admission policy's ([Admission policy](../policy/CHARTER.md#next-to-other-domains)).
  This domain owns the image constraint and its trust, not the engine that runs it.

None of these refusals drops a filed item or argues a permanent "never", so
none goes to the batched refusal brief #2306.

## Next to other domains

- **Admission policy** owns the Gatekeeper engine, the audit-first promotion
  procedure and the admission gate. Images owns image admission: the
  `KoreImageDigest` constraint, the `image-policy` chart and the signer trust
  each environment's image authority renders
  ([Admission policy](../policy/CHARTER.md#next-to-other-domains)). The
  constraint's files sit inside Admission policy's `infra/policies/gatekeeper/`
  glob; see the open questions. The gate's fail-closed rule, that admission stays
  closed until its prerequisites prove ready, is Admission policy's; image
  admission is one of those prerequisites.
- **Local environment** owns `kore local`, `infra/environments/local/**` and the
  host locks. Images owns the local registry, local signing and publishing into
  k3d, and the local image modules in `tools/kore/src/images/`
  ([Local environment](../local-environment/CHARTER.md#next-to-other-domains)).
  Local environment calls these and owns none of them.
- **Data protection** owns `tools/kore/integration/images/kore-backup-image.docker.spec.ts`,
  the spec of the `kore-backup` image's contents and behaviour. Images builds and
  signs that image by digest and owns none of its spec
  ([Data protection](../data-protection/CHARTER.md#next-to-other-domains)).
- **Platform releases** owns the chart lock and the `charts` and `charts-main`
  jobs of the release workflow. Images owns the release image lock and the
  platform mirror, including the lock-digests module that keeps the previous
  digests a revert needs ([Platform releases](../platform-releases/CHARTER.md)).
- **App release pipeline** turns a candidate into a bump pull request. A
  candidate is the signed digest that Images produces; the bump and the revert
  are the pipeline's.
- **Evidence and activation** owns the clearances and outcomes that prove a
  candidate fit to turn a flag on. Images does not decide either.
- **Names and certificates** owns the platform DNS and the local CA, which
  Local environment's charter cites from [Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md#decision).
  The registry uses both; it owns neither.
- **Secrets** owns the OpenBao paths and the token rotation that reaches its
  users. The registry's credentials are Images', as [Authenticate and authorize the internal registry with a proxy sidecar](decisions/0034-registry-authentication-and-authorization.md) and [Rotate the registry credentials with an ordered, resumable command](decisions/0055-registry-credential-rotation.md) decide.
- **Kore CLI** owns the command table, the mutation wrapper, the lock and the
  journal that every `kore` command runs in, and the rules those commands keep:
  consent before destruction, the named environment and context on each
  mutation, and validation before any mutation
  ([Kore CLI](../cli/CHARTER.md#next-to-other-domains);
  [AGENTS.md](../../principles/safety/README.md), Safety). Images' commands run through
  them: pruning an image or a tag asks first, and the overlay and the catalog
  validate before any image is pushed or admitted.
- **Mesh and network security** owns mesh enrollment. Images' inclusion label for
  Policy Controller image admission is not mesh enrollment
  ([context map, terms with two meanings](../terms-with-two-meanings.md)).

## Invariants

- **Digest, never tag.** A workload runs only from a digest-qualified image that
  the trusted signer signed ([Trust images by release-automation signature, not by registry](decisions/0005-release-automation-signed-image-trust.md#decision);
  [Require digest-pinned images and read the smoke token from the cluster](decisions/0073-digest-required-admission.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Deploy often from one trusted release).
- **Only protected release automation may sign.** Verification is bound to an
  exact workload identity, not to a registry or a developer
  ([Trust images by release-automation signature, not by registry](decisions/0005-release-automation-signed-image-trust.md#decision)).
- **A local build never alters the release lock.** The local signature and the
  local digest stay in the local cluster
  ([Deliver locally signed images by digest into the local cluster](decisions/0015-local-signed-image-delivery.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Deploy often from one trusted release).
- **One registry address per environment.** Every reference derives from it and
  nothing duplicates it ([The registry address is a per-environment platform variable](decisions/0031-registry-address-platform-variable.md#decision)).
- **The registry is served over verified TLS, with separate push and read-only
  identities** ([Serve the internal registry over TLS and verify it everywhere](decisions/0058-registry-transport-tls.md#decision);
  [Authenticate and authorize the internal registry with a proxy sidecar](decisions/0034-registry-authentication-and-authorization.md#decision)).
- **Registry credentials stream, never sit on disk or in git in plaintext**
  ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store; [Authenticate and authorize the internal registry with a proxy sidecar](decisions/0034-registry-authentication-and-authorization.md#decision)).
  The cosign kubeconfig reads from a file descriptor
  ([Cosign reads the pinned kubeconfig from a file descriptor](decisions/0087-cosign-reads-the-pinned-kubeconfig-from-a-file-descriptor.md#decision)).
- **Every chart image is digest-pinned and approved.** The mirror copies each
  approved platform image by digest and verifies its provenance
  ([Platform image mirror](decisions/0033-platform-image-mirror.md#decision);
  [Managed platform images from the mirror](decisions/0044-managed-platform-images-from-the-mirror.md#decision)).
- **Warn before enforce.** An application namespace starts in warn; the
  environment's trust mode, warn or enforce, is schema-validated and rendered into
  every policy ([Application namespace image admission](decisions/0032-application-namespace-image-admission.md#decision);
  [AGENTS.md](../../principles/platform/README.md), A change activates in stages, each on proof).
- **Runtime images are distroless.** Every runtime image Kore builds or templates
  has no shell and no package manager
  ([Application runtime images are distroless; builder stages can be anything](decisions/0116-application-runtime-images-are-distroless-builder-stages-can-be-anything.md#decision)).

## Owned code

The context map gives Images no Code line: only the dormant domains carry one,
and Images is an active product whose code the map names only in prose. So
**every glob below goes beyond a Code line.** Each is drawn from the map's own
statements (the registry, the release image lock, `tools/kore/src/images/`), from
the merged charters that name Images as owner (Policy, Local environment, Platform
releases), and from the ADRs whose home is Images. The challenger should check
each one. The open questions list the globs that a charter or the map contests.

- `docs/domains/images/**`: this domain's charter, capabilities and glossary.
- `tools/kore/src/images/**`: the image modules: the registry client, the
  registry's forward, TLS, rotation, pruning and service; the local image build,
  publish, signer, reuse and tags; the k3d registry trust; the release image,
  the image lock and its digests; the platform image lock; the rendered-image
  check. The map says "The k3d registry trust and local image modules in
  `tools/kore/src/images/` stay with Images" (Local environment's Code line). The
  map does not name the rest of this glob. Local environment names its local
  modules Images'; Platform releases names `lock-digests.ts` Images'. The rest of
  the glob is this draft's claim beyond the map, open question 1.
- `tools/kore/integration/images/local-*`, `registry-*`, `approved-images-*`,
  `cosign-*`, `image-lock*` and `managed-lock*`: the integration specs of those
  modules. `kore-backup-*` in that folder is Data protection's, not Images'
  ([Data protection](../data-protection/CHARTER.md#next-to-other-domains)).
- `tools/*/integration/contracts/images/**`: the contract tests this domain writes
  as a requester ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md#decision)).
- `infra/catalog/images.lock.json`: the release image lock. Map: "Images' charter
  places it".
- `infra/catalog/seeds.yaml` and `infra/catalog/approved-images.yaml`, with
  `infra/catalog/schemas/approved-images.schema.json`: the approved platform
  images ([Platform image mirror](decisions/0033-platform-image-mirror.md#refinement-every-platform-image-is-digest-pinned-and-approved)).
- `infra/charts/oci-registry/**`: the registry chart. Map: "Images owns the
  registry".
- `infra/charts/image-policy/**`: the image-policy chart. Admission policy's and
  Local environment's charters both name it Images'.

Not claimed, and listed as open questions:

- `.github/workflows/release.yaml`, which holds Platform releases' charts jobs and
  Images' release and mirror jobs.
- `infra/policies/gatekeeper/koreimagedigest*` and `img-*`, the image constraints
  that Admission policy's charter names as Images' but which sit in the folder
  the map gives Admission policy.
- `infra/environments/local/values/image-policy.yaml`, which sits under Local
  environment's glob.
- `registry.address` in each environment's `environment.yaml`, the environment
  files' owner.
- `tools/kore/src/cli/image-lock-flag*`, the flag that checks the release lock.
- `tools/kore/integration/cluster-registry-trust.spec.ts` and
  `platform.registry-trust-status.spec.ts`, which no charter names.
- `tools/kore/src/cluster/k3d-*` and `tools/kore/src/runtime/host-*`, which the
  map gives Local environment.
- The `kore-policy-sync` and `kore-hostname-ownership*` charts, which Admission
  policy and Name serving own.

## Capability requests

This domain files no capability request today. The registry's trust of the local
CA and the platform DNS name it serves under come from Names and certificates'
decided ADRs ([Local names resolve through platform DNS and one loopback entry point](../names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md#decision)),
a use listed under Next to other domains, not a request.

## Decisions

This domain's ADRs, from [`docs/decisions/classification.yaml`](../../decisions/classification.yaml),
with their status. They stay at their current paths in `docs/decisions/` until
they are moved into this folder; `harness adr move` records each move in
[`moved.md`](../../decisions/moved.md).

Accepted:
[0005](decisions/0005-release-automation-signed-image-trust.md),
[0015](decisions/0015-local-signed-image-delivery.md),
[0026](decisions/0026-seed-manifest.md),
[0028](decisions/0028-image-trust-authority.md),
[0031](decisions/0031-registry-address-platform-variable.md),
[0032](decisions/0032-application-namespace-image-admission.md),
[0033](decisions/0033-platform-image-mirror.md),
[0034](decisions/0034-registry-authentication-and-authorization.md),
[0044](decisions/0044-managed-platform-images-from-the-mirror.md),
[0055](decisions/0055-registry-credential-rotation.md),
[0056](decisions/0056-platform-image-inventory.md),
[0058](decisions/0058-registry-transport-tls.md),
[0073](decisions/0073-digest-required-admission.md),
[0083](decisions/0083-k3d-publishes-through-the-node-containerd-client.md),
[0084](decisions/0084-k3d-registry-trust-through-a-mounted-ca-directory.md),
[0087](decisions/0087-cosign-reads-the-pinned-kubeconfig-from-a-file-descriptor.md),
[0116](decisions/0116-application-runtime-images-are-distroless-builder-stages-can-be-anything.md),
[0143](decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md),
[0145](decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md),
[0181](decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md).

Proposed, not cited as invariants:
[0170](decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md),
[0185](decisions/0185-an-application-image-is-bound-to-its-record-by-one-enforce-policy-per-record-over-its-release-digests.md).

It also leans on [Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)
(the charter's shape) and on [Worktrees sharing a cluster share its locks, tags and forward](../local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)
for the tag reuse and pruning that Local environment decides and Images' code runs.

## Open questions

For the owner and the challenger:

1. **No Code line for Images.** The context map gives Images no Code line, so
   every glob under Owned code is drawn from prose. The map (#2277) should carry
   a Code line for this product, or the owner confirms these globs.
2. **`.github/workflows/release.yaml` is split.** Platform releases names it as
   shared, with Images' `release` and `mirror` jobs, and says the two lanes settle
   it when Images drafts its charter. This draft does not claim the file. Settle
   whether the file is split by job, or owned by one domain with a job-level rule.
3. **The image constraints in `infra/policies/gatekeeper/`.** Admission policy's
   charter names `koreimagedigest*` and `img-*` as Images', but the map's Code line
   for Admission policy covers the whole folder. Confirm the constraints move to
   Images by the map's text, or keep them with Admission policy.
4. **`infra/environments/local/values/image-policy.yaml`.** Local environment's
   charter names it Images' while its glob sits in Local environment's Code line.
   Confirm which domain's glob wins.
5. **`registry.address` in each `environment.yaml`** ([The registry address is a per-environment platform variable](decisions/0031-registry-address-platform-variable.md)) is written once per
   environment. Its file's owner is not named here.
6. **Whether #1565, #1567 and #1568 may start before [App images are trusted by the platform workflow's identity and three attestations](decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) is accepted.**
   [App images are trusted by the platform workflow's identity and three attestations](decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) was accepted on 2026-12-02, so its trust basis is decided. What is
   still open is #1568's flag: it names none, and CAPABILITIES.md keeps it out
   until it does.
7. **A new file in `tools/kore/integration/images/` with another prefix.** The
   owns globs list six prefixes, and the owns matcher has no exclusion syntax. A
   new spec file whose name starts with none of them is owned by no domain until
   a glob is added here or in its domain's charter.
8. **The release lock's name.** The map's Lock entry calls
   `infra/catalog/images.lock.json` the release lock, beside Platform releases'
   chart lock. This charter and its glossary keep Release image lock until the
   naming pass (#2573) decides whether to align the name or rename it.

For the naming pass (#2573), homonym and shared-term candidates the map does not
list, and unowned files:

- **Admission.** The map's glossary names an _admission gate_ (Admission policy)
  and, under Admission policy, "image admission" (Images, per Admission policy's
  charter). The map has no homonym entry for it.
- **Attestation.** [App images are trusted by the platform workflow's identity and three attestations](decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md)'s three attestations (eval result, flags, migration
  plan) use the word for the evidence a candidate carries; Evidence and activation
  names eval results and clearances. The map has no entry.
- **Signer and trust.** "Image trust authority" ([The image trust authority](decisions/0028-image-trust-authority.md)), "signer trust" (Admission
  policy's charter) and "trust list" (#1568) are three terms for one trust
  record. The map has no entry.
- **Unowned files:** `tools/kore/src/cli/image-lock-flag*`, the flag that checks
  the release lock (`kore validate --platform-image-lock`, [Managed platform images from the mirror](decisions/0044-managed-platform-images-from-the-mirror.md)); and
  `tools/kore/integration/cluster-registry-trust.spec.ts` and
  `platform.registry-trust-status.spec.ts`. The Kore CLI charter says the first
  stays with its domain, and no charter names it.

## Anything this draft could not decide

- Which domain owns `.github/workflows/release.yaml` and the image constraints
  (open questions 2 and 3). The draft claims neither and links both.
- The glob set itself, since the map gives Images no Code line (open question 1).
