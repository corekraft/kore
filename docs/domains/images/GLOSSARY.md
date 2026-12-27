---
status: active
summary: The terms Images: supply and trust uses in its own sense, from the candidate and the signed digest to the release image lock, the platform image mirror, the registry address and the trust authority; shared terms link the context map, and the homonym candidates the map does not list stay open for the naming pass.
last-verified: 2026-11-30
---

# Images: supply and trust glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the product-lane terms (capability, domain, charter, platform-wide
ADR) and _code domain_. The domain terms it shares with another domain are
listed at the end, linked to the map and not repeated here. Three words here have
another meaning elsewhere, and the map lists each as a pair under
[Terms with two meanings](../terms-with-two-meanings.md): **Candidate**,
**Lock** and **Enrollment**. Lock's Images sense is the release image lock defined
below, and Enrollment's is image admission enrollment.

**Candidate**:
An image digest that release automation built and signed but that is not yet
deployed. The App release pipeline turns it into a bump; this domain produces it.
_Avoid_: Build, artifact, release (alone)

**Digest**:
The content address of one image manifest, written `sha256:` and a hex string.
A workload runs only from a digest, never from a tag, and the cluster admits only
a digest its signer signed ([Require digest-pinned images and read the smoke token from the cluster](decisions/0073-digest-required-admission.md#decision)).
_Avoid_: Hash, sha, version

**Release automation**:
The protected workflow that builds a platform image, signs its digest and records
it. It is the only signer the cluster admits, and verification is bound to its
exact workload identity, not to a registry or a developer
([Trust images by release-automation signature, not by registry](decisions/0005-release-automation-signed-image-trust.md#decision)).
_Avoid_: CI, pipeline, build job

**Signed digest**:
A digest with a signature from release automation, or from a **Local key**, that
covers it. Admission reads the signature and accepts the digest it covers, and no
other reference
([Trust images by release-automation signature, not by registry](decisions/0005-release-automation-signed-image-trust.md#decision);
[Deliver locally signed images by digest into the local cluster](decisions/0015-local-signed-image-delivery.md#decision)).
_Avoid_: Signed image (alone), attested image

**Local key**:
The key that signs a local candidate's digest. It stays in the local cluster and
signs for that cluster only, so a local signature is never admitted outside it
([Deliver locally signed images by digest into the local cluster](decisions/0015-local-signed-image-delivery.md#decision)).
_Avoid_: Dev key, local signer

**Local registry**:
The registry on the local cluster, reached by its name and not by a port-forward
([The local registry is reached by name, and its port-forward is retired](decisions/0145-the-local-registry-is-reached-by-name-and-its-port-forward-is-retired.md#decision)).
k3d publishes into it through the node's containerd client
([Publish to the registry on k3d through the node's containerd client](decisions/0083-k3d-publishes-through-the-node-containerd-client.md#decision)),
and its nodes trust its CA from a mounted directory
([Trust the registry CA on k3d through a mounted CA directory](decisions/0084-k3d-registry-trust-through-a-mounted-ca-directory.md#decision)).
_Avoid_: Local cache, dev registry

**Registry address**:
The one `registry.address` each environment declares as a platform variable.
Every image reference derives from it, and nothing else writes the location
([The registry address is a per-environment platform variable](decisions/0031-registry-address-platform-variable.md#decision)).
_Avoid_: Registry host, registry URL, registry endpoint

**Registry identity**:
One of two identities the registry grants: a push identity and a read-only one.
Kore generates each and streams it to the cluster as a Secret, never to disk or
git in plaintext ([Authenticate and authorize the internal registry with a proxy sidecar](decisions/0034-registry-authentication-and-authorization.md#decision)).
Its credentials rotate through an ordered, resumable command
([Rotate the registry credentials with an ordered, resumable command](decisions/0055-registry-credential-rotation.md#decision)).
_Avoid_: Registry user, registry password, registry token

**Managed registry forward**:
The tailnet forward through which the controller reaches a managed registry
([The controller reaches a managed registry through a forward over the tailnet](decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md#decision)).
It is not the local registry's name-based path.
_Avoid_: Tunnel, port-forward

**Platform image**:
An image the platform runs, not an application's. Every platform image is pinned
to an exact version and digest and is on one of the two approved lists
([Platform image mirror](decisions/0033-platform-image-mirror.md#refinement-every-platform-image-is-digest-pinned-and-approved)).
_Avoid_: System image, infra image

**Approved list**:
The two files that name the approved platform images: `infra/catalog/seeds.yaml`,
the bootstrap seeds, and `infra/catalog/approved-images.yaml`, every other platform
image. The second is checked against `infra/catalog/schemas/approved-images.schema.json`
([Platform image mirror](decisions/0033-platform-image-mirror.md#refinement-every-platform-image-is-digest-pinned-and-approved)).
_Avoid_: Allow list, image catalog

**Seed manifest**:
The bootstrap seeds: the images that run before the verifier can, so they are
known before admission can check them ([The seed manifest](decisions/0026-seed-manifest.md#decision)).
It is the first of the two approved lists.
_Avoid_: Seed list (alone), bootstrap image list

**Next digest**:
The one newer digest that an approved platform image may name, in the `next`
field of its approved entry. Each name has at most one. The next digest comes
from the same upstream repository as the approved image and has signed
provenance. Only the release mirror reads it, and it leaves the entry when the
pin moves to it ([Platform image mirror](decisions/0033-platform-image-mirror.md#refinement-a-next-digest-is-mirrored-before-its-pin-moves)).
_Avoid_: Pending digest, staged digest, canary image

**Platform image inventory**:
The record of every running platform image, taken before the
[admission gate](../shared-domain-terms-operator-portal-to-kore-cli.md#from-admission-policy) opens ([Inventory running platform images before the gate opens](decisions/0056-platform-image-inventory.md#decision)).
_Avoid_: Image scan, SBOM

**Platform image mirror**:
The copy a tag-gated release job makes of each approved platform image, by digest,
into the mirror. The job verifies the image's recorded upstream provenance and
signs the mirrored digest ([Platform image mirror](decisions/0033-platform-image-mirror.md#decision)).
_Avoid_: Registry cache, pull-through cache

**Release image lock**:
The file `infra/catalog/images.lock.json`, which the release attaches and which
pins each platform image by digest. A local build never alters it
([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release;
[Managed platform images from the mirror](decisions/0044-managed-platform-images-from-the-mirror.md#decision)).
Not the chart lock, which the Platform releases domain owns. The map's Lock entry
calls this file the release lock; the name stays Release image lock until the
naming pass (#2573) decides ([CHARTER.md](CHARTER.md#open-questions)).
_Avoid_: Image pin file, digest file

**Image trust authority**:
The one trust authority each environment declares. It renders the cluster's image
policy, and so it decides which signer the cluster trusts
([The image trust authority](decisions/0028-image-trust-authority.md#decision)).
The naming of this record is open; see Open for the naming pass.

**Trust mode**:
The environment's image admission mode, warn or enforce. The schema validates it,
and it is rendered into every image policy. A new application namespace starts in
warn, as its observe stage
([Application namespace image admission](decisions/0032-application-namespace-image-admission.md#decision);
[AGENTS.md](../../principles/platform/README.md), A change activates in stages, each on proof). Its enforcement
words are open for the naming pass.
_Avoid_: Enforcement mode (alone)

**Image admission enrollment**:
An application namespace's membership in image admission: warn first, then enforce
([Application namespace image admission](decisions/0032-application-namespace-image-admission.md#decision)).
A namespace that git delivers is enrolled by the component that creates it
([Namespaces delivered from git are enrolled in image admission by their creator](decisions/0181-namespaces-delivered-from-git-are-enrolled-in-image-admission-by-their-creator.md#decision)).
It is not mesh enrollment; the map's Enrollment entry records the difference.
_Avoid_: Mesh enrollment, opt-in

**Image constraint**:
The Gatekeeper constraint `KoreImageDigest` that checks image digests, an instance
of a template. Its files sit in Admission policy's folder, which the open
questions in [CHARTER.md](CHARTER.md#open-questions) name. The engine that runs it
is Admission policy's.
_Avoid_: Image policy (for the constraint alone), digest rule

## Platform workflow and attestations

**Platform workflow**:
The reusable workflow the platform owns, which every application repository
calls pinned by commit SHA. It builds the image, runs the deterministic evals
and signs the **Attestations**; its identity is the only signer admission
trusts, so an application can call the evals but cannot fake their result.
_Avoid_: Pipeline, CI template

**Attestation**:
A signed statement about one image digest made by the **Platform workflow**: the
eval result, the declared flags, or the classified migrations. Admission requires
the image signature and every attestation before a pod runs.
_Avoid_: Provenance, report

## Shared domain terms this domain uses

Each is defined once in the [context map](../context-map.md#shared-domain-terms),
or, for the Admission policy and Local environment terms, in
[Shared domain terms: Operator portal to Kore CLI](../shared-domain-terms-operator-portal-to-kore-cli.md),
and used here in the same sense:

- **Constraint**, **Dryrun** and **Deny**, the Admission policy terms the image
  constraint runs under.
- **Admission gate**, the application admission gate Admission policy owns, which
  the platform image inventory is taken before.
- **Local environment** and **Local overlay**, the environment this domain's local
  registry and local signing run in.
- **Distroless runtime image**, the runtime image rule [Application runtime images are distroless; builder stages can be anything](decisions/0116-application-runtime-images-are-distroless-builder-stages-can-be-anything.md) sets. The golden
  path and Data protection use it in the same sense.

Three of the map's [Terms with two meanings](../terms-with-two-meanings.md)
also apply here: **Candidate**, defined above, **Lock**, whose Images sense is
the release image lock, and **Enrollment**, whose Images sense is image admission
enrollment.

## Open for the naming pass

The map does not list these homonym candidates, so none is defined here as a shared
term. They go to the naming pass (#2573) as open questions in
[CHARTER.md](CHARTER.md#open-questions):

- **Admission**: this domain says image admission, and the map's glossary lists
  only the admission gate (Admission policy).
- **Attestation**: [App images are trusted by the platform workflow's identity and three attestations](decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md)'s attestations are decided (accepted 2026-12-02), and the map has no entry.
- **Signer and trust**: the image trust authority, a trust list and the signer
  trust are one record under three names. The map has no entry.
- **Warn and enforce**: [Application namespace image admission](decisions/0032-application-namespace-image-admission.md)'s trust mode words. The map's Dryrun entry lists
  "warn mode" as an alias to avoid, so the naming pass decides the pair.
