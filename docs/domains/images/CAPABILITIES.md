---
status: active
summary: The capabilities Images: supply and trust offers, each decided by an accepted ADR, with its status written by harness capability status from its evidence, its flag or the reason it has none, the products it serves and its items; the filed image work waits on ADR 0170.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: signed-digest-admission,
      title: "A workload runs only from a digest that protected release automation signed",
      status: decided,
      flag: none,
      flag-reason: "No feature flag guards it; how strictly an environment enforces it is the trust mode its overlay declares today (ADR 0032). Whether warn to enforce should be a flag is the open question at the end of this file",
      products: [images],
      items: [],
      decided-by: [5, 73],
      environments: {},
    },
    {
      id: local-signed-delivery,
      title: "A local candidate is pushed, signed by digest and admitted only on the local cluster",
      status: decided,
      flag: none,
      flag-reason: "It acts only on the developer's own local cluster, which kore local up converges; no shared environment is touched, so no feature flag guards it",
      products: [images, local-environment],
      items: [],
      decided-by: [15, 83, 84, 87, 145],
      environments: {},
    },
    {
      id: environment-registry,
      title: "Each environment has one registry address, verified TLS, separate identities and an ordered credential rotation",
      status: decided,
      flag: none,
      flag-reason: "The address, TLS and identities are configuration each environment's overlay declares; no feature flag switches a registry on",
      products: [images],
      items: [],
      decided-by: [31, 34, 55, 58, 143],
      environments: {},
    },
    {
      id: platform-image-mirror,
      title: "Each approved platform image is copied by digest into the mirror, signed there and locked for the release",
      status: decided,
      flag: none,
      flag-reason: "It runs in the tag-gated release job, which decides what ships; no feature flag guards the release lock",
      products: [images],
      items: [],
      decided-by: [33, 44],
      environments: {},
    },
    {
      id: bootstrap-image-seeds,
      title: "The images that run before the verifier are seeded, and every running platform image is inventoried before admission opens",
      status: decided,
      flag: none,
      flag-reason: "These are ordering rules that run before admission opens; no feature flag guards them",
      products: [images],
      items: [],
      decided-by: [26, 56],
      environments: {},
    },
    {
      id: image-admission-by-trust-authority,
      title: "Each environment's trust authority renders the image policy, and every application namespace is enrolled warn first, then enforce",
      status: decided,
      flag: none,
      flag-reason: "The environment's trust authority and trust mode, declared in its overlay and rendered into the policy, decide admission; no feature flag guards them today. Whether warn to enforce should be a flag is the open question at the end of this file",
      products: [images, suborgs],
      items: [],
      decided-by: [28, 32, 181],
      environments: {},
    },
  ]
---

# Images: supply and trust capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

None of the six has a flag. Each is a trust, delivery or configuration rule that
an environment's overlay or the release job already decides, and none switches
on a behaviour a flag would hold back. None has a `shape:impl` item, so the
status command does not count any as `built` yet, though each is in force today.
The one contested point is how an environment moves from warn to enforce, which
the open question at the end of this file sets out.

## signed-digest-admission

Only protected release automation signs a platform image, and the cluster admits
only a digest-qualified image that the signature covers.

- **Decided by**
  [ADR 0005](../../decisions/0005-release-automation-signed-image-trust.md#decision)
  (accepted) and
  [ADR 0073](../../decisions/0073-digest-required-admission.md#decision)
  (accepted).
- **Flag:** none. No feature flag guards it today; the environment's trust mode
  sets how strictly admission enforces it
  ([ADR 0032](../../decisions/0032-application-namespace-image-admission.md#decision)).
  Whether warn to enforce should be a flag is the open question at the end of this file.
- **Products:** Images itself.
- **Items:** none filed against it.
- **Environments:** none; a `flag: none` capability has no activation.

## local-signed-delivery

On the local cluster, `kore` pushes a candidate, reads its manifest digest and
signs that digest with a local key that stays in the cluster; the cluster admits
it by digest. The k3d node publishes through its containerd client and trusts the
registry CA from a mounted directory, and the local registry is reached by name.

- **Decided by**
  [ADR 0015](../../decisions/0015-local-signed-image-delivery.md#decision),
  [ADR 0083](../../decisions/0083-k3d-publishes-through-the-node-containerd-client.md#decision),
  [ADR 0084](../../decisions/0084-k3d-registry-trust-through-a-mounted-ca-directory.md#decision),
  [ADR 0087](../../decisions/0087-cosign-reads-the-pinned-kubeconfig-from-a-file-descriptor.md#decision)
  and
  [ADR 0145](../../decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md#decision),
  all accepted.
- **Flag:** none. It acts only on the developer's own local cluster, which
  `kore local up` converges. No shared environment is touched.
- **Products:** Images itself, and Local environment, which files against it
  ([ADR 0015](../../decisions/0015-local-signed-image-delivery.md#decision); the
  [context map](../context-map.md#who-asks-whom)).
- **Items:** none filed against it.
- **Environments:** none.

## environment-registry

Each environment has one `registry.address`, from which every image reference
derives. The registry is served over TLS that every client verifies, with
separate push and read-only identities that kore generates and streams as
Secrets, rotated by an ordered, resumable command. A managed registry is reached
through a forward over the tailnet.

- **Decided by**
  [ADR 0031](../../decisions/0031-registry-address-platform-variable.md#decision),
  [ADR 0034](../../decisions/0034-registry-authentication-and-authorization.md#decision),
  [ADR 0055](../../decisions/0055-registry-credential-rotation.md#decision),
  [ADR 0058](../../decisions/0058-registry-transport-tls.md#decision)
  and
  [ADR 0143](../../decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md#decision),
  all accepted.
- **Flag:** none. The address, TLS and identities are configuration each
  environment's overlay declares.
- **Products:** Images itself.
- **Items:** none filed against it.
- **Environments:** none.

## platform-image-mirror

A tag-gated release job copies each approved platform image by digest into the
mirror, verifies its recorded upstream provenance and signs the mirrored digest.
The release attaches the image lock `infra/catalog/images.lock.json`.

- **Decided by**
  [ADR 0033](../../decisions/0033-platform-image-mirror.md#decision)
  and
  [ADR 0044](../../decisions/0044-managed-platform-images-from-the-mirror.md#decision),
  both accepted.
- **Flag:** none. It runs in the release job, which decides what ships; no
  feature flag guards the release lock.
- **Products:** Images itself.
- **Items:** none filed against it.
- **Environments:** none.

## bootstrap-image-seeds

The seed manifest lists the images that run before the verifier can, and the
platform image inventory records every running platform image before the
admission gate opens.

- **Decided by**
  [ADR 0026](../../decisions/0026-seed-manifest.md#decision)
  and
  [ADR 0056](../../decisions/0056-platform-image-inventory.md#decision),
  both accepted.
- **Flag:** none. These are ordering rules that run before admission opens.
- **Products:** Images itself.
- **Items:** none filed against it.
- **Environments:** none.

## image-admission-by-trust-authority

Each environment declares one image trust authority, which renders the cluster
image policy. An application namespace is enrolled in image admission warn first,
then enforce, and a namespace that git delivers is enrolled by the component that
creates it. Mandatory enrollment has no flag to skip it.

- **Decided by**
  [ADR 0028](../../decisions/0028-image-trust-authority.md#decision),
  [ADR 0032](../../decisions/0032-application-namespace-image-admission.md#decision)
  and
  [ADR 0181](../../decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md#decision),
  all accepted.
- **Flag:** none. The trust authority and trust mode are declared in the
  overlay and rendered into the policy, and no feature flag guards them today.
  Whether warn to enforce should be a flag is the open question at the end of this file.
- **Products:** Images itself, and Suborg tenancy, which files against it for
  enrollment ([ADR 0181](../../decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md#decision);
  the [context map](../context-map.md#who-asks-whom)). Admission policy owns the
  engine and the gate that run this policy
  ([charter, next to other domains](CHARTER.md#next-to-other-domains)).
- **Items:** none filed against it.
- **Environments:** none.

## Not yet a capability

Each item below is filed in Images' lane, and none is listed above, because no
accepted ADR decides it. The status command would refuse each one.

- **#1565, #1567 and #1568**, the platform workflow's build, attestation and
  trust list. Their basis is
  [ADR 0170](../../decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md),
  which is `proposed`. Once it is accepted, each is added with its flag named
  there and `decided-by` naming ADR 0170.
- **#1661**, the copy of each image a record names into the vps registry. The
  charter cites no accepted ADR for it, so it has no `decided-by` yet.
- **ADR 0185**, which binds an application image to its record by one enforce
  policy per record. It is `proposed`, and it is not cited as a capability.
- **ADR 0116**, which makes runtime images distroless. It is accepted and the
  charter states it as an invariant, but no offer in the charter covers it, so
  it is not a capability here. The charter's offers need a line for it first.

## Open questions

1. **How warn to enforce is turned on and proven.** Today an environment moves
   from warn to enforce by a trust-mode value in its overlay. The schema validates
   it, and it is rendered into the image policy
   ([ADR 0032](../../decisions/0032-application-namespace-image-admission.md#decision)).
   No flag gates it, and no recorded live-run outcome is needed before it takes
   effect. The counter-argument: enforce starts refusing workloads, the same kind of
   change AGENTS.md lets only `harness flag activate` turn on, after a recorded
   live proof. Calling it overlay configuration takes the strictest switch in this
   domain out of the flag gate and out of the owner's view. ADR 0170's filed work
   (#1568, already behind a flag) tightens the same admission path. The owner
   decides whether the switch becomes a flag activated after a live proof, or stays
   overlay configuration with its proof recorded alongside the overlay change.
