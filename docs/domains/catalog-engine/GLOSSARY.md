---
status: active
summary: The terms the catalog engine uses in its own sense, from a catalog component and the install order to the readiness check, the fail-fast watcher and render redaction; shared terms link to the context map, and the homonyms the map does not list are open questions.
last-verified: 2026-11-30
---

# Catalog engine glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms): from it this
domain uses the delivery loop terms (safety pattern, two-way door), the flag
terms (feature flag, environment flag) and _code domain_. Two shared domain
terms are used here in their shared sense, defined once in the
[Shared domain terms: Operator portal to Kore CLI](../shared-domain-terms-operator-portal-to-kore-cli.md): **Admission gate** and
**Argo CD**.

The context map's [Terms with two meanings](../terms-with-two-meanings.md)
lists Manifest, Claim, Release and Resume with this domain's senses, and
**Readiness manifest** below is one more sense of the listed Manifest term, not
a new homonym. The other homonyms this domain meets that the map does not list
are open questions below, for
[#2573](https://github.com/corekraft/kore/issues/2573) to settle, and no entry
here claims them as listed.

**Component**:
A release the catalog declares in `infra/catalog/components.yaml`, with its
namespace, its readiness checks, its CRD groups and its pinned version. The unit
the engine installs and waits on, one entry per component.
_Avoid_: Chart, app

**Catalog order**:
The install order the engine derives from `components.yaml` and never writes by
hand. Releases install in it, and the configuration phase follows bootstrap
([Declare releases, ownership, and versions in the catalog](decisions/0011-catalog-owned-releases-and-versions.md), [Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md)).
_Avoid_: Sequence, dependency list

**Bootstrap**:
The first install step of `kore platform up`. It installs the controllers and
image trust only, and nothing else ([Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md)).
_Avoid_: Init, setup

**Readiness check**:
A read-only check on one kind of resource, declared by a component, that the
wait and `status` both run, so a passing wait and a reported status cannot
disagree ([One set of readiness checks for waits and status](decisions/0016-release-readiness-checks-drive-wait-and-status.md)).
_Avoid_: Health probe (a Kubernetes probe is a different thing), healthcheck

**Readiness manifest**:
The versioned file `infra/catalog/readiness.yaml`, evaluated in one run. Its
recorded evidence is what opens the admission gate ([Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md)). It is one more
sense of the map's listed Manifest term, not a new homonym. Whether it is the
same term as the flag manifest is an open question below.
_Avoid_: Readiness file, gate config

**Fail-fast watcher**:
The read-only watch that runs beside each wait on a component's namespace. It
fails the wait with the cause it finds, so a failure names its cause and never
ends in a bare timeout ([Fail-fast readiness diagnosis](decisions/0035-fail-fast-readiness-diagnosis.md)).
_Avoid_: Timeout, monitor

**Restart readiness**:
The wait, bounded, for the API server's `/readyz` and a Ready node after a
cluster starts, before any apply ([Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md)). The bounded retry of transient
kubectl mutations that [Restart readiness and transient kubectl retry](decisions/0065-restart-readiness-and-transient-kubectl-retry.md) also decides runs in the Kore CLI's
[runner](../cli/GLOSSARY.md), not in this domain.
_Avoid_: Cluster ready, warm-up

**Runtime CRD group**:
An API group whose CRDs a component's controller installs at runtime. The
component that names it in `ownsCRDGroups` is the one status audits for it
([Own runtime-installed CRDs by API group, and audit them in status](decisions/0057-runtime-crd-ownership.md)).
_Avoid_: Owned group, CRD owner

**Provider-owned CRD group**:
An API group an environment overlay names in `providerOwnedCRDGroups`, with a
reason. Its CRDs count as the provider's, not as unowned, in `crd-ownership`
([Environments declare the CRD groups their provider owns](decisions/0088-provider-owned-crd-groups.md)).
_Avoid_: Provider CRD, excluded group

**Resources-only release**:
A release whose claims bind only once a consumer starts. Its wait covers hooks
only, and the reason is recorded in the release ([Resources-only releases do not wait on claims that bind later](decisions/0086-resources-only-releases-do-not-wait-on-claims-that-bind-later.md)).
_Avoid_: Hook-only release, no-wait release

**Probe patch**:
An integer probe field that a component's catalog patch sets on a target chart
that gives no value for it. Applied by the post-renderer, so render and upgrade
show the same output ([Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md)).
_Avoid_: Probe override, probe fix

**Post-renderer**:
The repository-kept Helm plugin under `infra/helm-plugins/kore-patch`, which
applies probe patches after Helm renders a chart ([Declarative probe patches through a Helm post-renderer](decisions/0089-declarative-probe-patches-through-a-helm-post-renderer.md)).
_Avoid_: Patch plugin, hook

**Function release**:
The catalog release for Crossplane composition Functions, which sits between
Crossplane and the PostgreSQL API. Its readiness check waits for each Function to
be Installed and Healthy ([Crossplane Functions are their own release with readiness checks](decisions/0023-crossplane-functions-own-release-and-readiness.md)).
_Avoid_: Function package, functions chart

**Redaction**:
The removal of secret-looking values from a rendered manifest before the engine
prints or writes it. Rendering stays read-only, and redaction changes only what
is printed ([Render for portability and redact rendered output](decisions/0021-render-redaction-and-portability-rendering.md)).
_Avoid_: Masking, scrubbing

## Open questions

These words are used by this domain and are not defined above. The map does not
list them as a pair. Each stays open for #2573 to settle, and none is claimed
as a listed pair.

- **Catalog**: the repository's `infra/catalog` and this domain.
- **Catalog entity**: the map gives this term to Operator portal, for Backstage's
  entry for a service. That is not a catalog release, which this domain calls a
  component, so the clash is named for #2573 to settle.
- **Configuration phase**: the phase [Bootstrap installs controllers and image trust only](decisions/0027-bootstrap-installs-controllers-and-image-trust-only.md) names for the releases that come
  after bootstrap.
- **Generation**: the `platform.kore.dev/activation-generation` label that
  bootstrap writes.
- **Flag manifest**: `infra/catalog/flags.yaml` and `config/flag-manifest`. The
  map lists the flag manifest as a shared term, so whether it and the readiness
  manifest ([Platform readiness manifest, evidence, and the closing gate](decisions/0067-platform-readiness-manifest-and-evidence.md)) name one thing needs the owner's ruling.
- **Owner**: the one owner per resource (AGENTS.md), and the `releaseOwner` fact
  that Platform releases reads.
