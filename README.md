# Kore

Kore is a provider-neutral Kubernetes platform with a Node.js/TypeScript command
line. Desired state lives in `infra/catalog`, environment overlays, Helm charts,
Crossplane APIs, and policy/observability assets. `kore` coordinates k3d,
Helm, kubectl, OpenTofu, and Kubernetes controllers without taking ownership of
their reconciliation loops.

For the plans, decisions, and reference files behind this, start at
[`docs/index.md`](docs/index.md). To run the platform, start with the
[operator guide](docs/guides/operator.md).

## Quick start

```sh
mise install
mise exec -- npm --prefix tools/kore install
mise exec -- npm --prefix tools/kore test
mise exec -- npm --prefix tools/kore run test:opa
mise exec -- npm --prefix tools/kore run kore -- doctor --environment local
mise exec -- npm --prefix tools/kore run kore -- validate --environment local
mise exec -- npm --prefix tools/kore run kore -- local up --environment local
```

`local up` creates or reuses the k3d cluster `kore-local`, reconciles the platform and local
trust, generates/reuses a local API token and syncs local secrets, builds each
locked application, publishes it to the in-cluster registry, signs and verifies
the registry digest, then deploys that exact digest. With `agent-substrate`, `agent-runtime-service` and `local-substrate-opening` on in `kore-local`, `local up` fetches both platform locks itself into `.kore/start-locks`, and a `--platform-chart-lock` or `--platform-template-lock` you pass wins. The token is stored at
`.kore/state/environments/<environment>/reference-api-token` with owner-only permissions and survives
`local down --prune`; it is never committed. No new encrypted secret enters
git ([Application secrets never enter git, not even encrypted](docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md)).
The listed local document `infra/environments/local/secrets/sops-canary.enc.yaml` stays.

The registry location is one per-environment variable, `registry.address` in
`environment.yaml` (local: `10.96.0.50:5000`, inside `cluster.serviceCidr`;
remote: a hostname such as `registry.example.internal`). Kore derives the
registry Service pin, the image policy glob, and every push, sign, and deploy
reference from it, so changing it there moves everything
([The registry address is a per-environment platform variable](docs/domains/images/decisions/0031-registry-address-platform-variable.md)).

The platform's names are one per-environment field too, `platform` in
`environment.yaml`: `domain` (local: `kore.internal`) and `organizationId`
(`platform`). The local domain is `kore.internal` ([vps v1 is every applicable flag proven live, one per run, from release locks](docs/decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md)). `kore.local` was a deprecated
alias, a listener on the local Gateway with no names of its own, and is removed
([The kore.local listener and the 8443 mapping are removed](docs/domains/names-certificates/decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md)). The names under `kore.internal` resolve only
while the resolver file is installed
(`kore dns install`). `kore` validates both before any cluster command (a lowercase DNS
name of at least two labels, and one lowercase label). `domain` is the field
every copy of the domain derives from: the Gateway hostname, the platform APIs,
Keycloak and Backstage `platformDomain`, the certificate host, the reference
application's route host and the delivery path's `platformDomain`.
`organizationId` builds the platform organization's wildcard
`*.<organizationId>.<domain>`, the registry hostname
`registry.<organizationId>.<domain>` and the host DNS check's
`<organizationId>.<domain>`, and, behind their flags, the shared Gateway's route
domain (`platform-shared-gateway`), the Organization zone default
(`platform-hostname-ownership`) and the database routes (`database-routes`). It
does not yet name the platform `Organization` resource or the golden-path load
test's hostname, which both use the literal `platform`, so changing it moves the
derived hosts and not those two. A values file or chart default that repeated the
domain would be a second owner, so none do; a service host is
`<service>.<organizationId>.<domain>`
([Bring organization domains by delegation, with one platform default zone each](docs/domains/names-certificates/decisions/0042-organization-domains-by-delegation.md)). A
check renders the platform Gateway and the routes attached to it and fails when
a route host has no listener hostname that serves it.

An overlay may also carry a `features:` map of flag name to boolean, off unless
set `true`. `kore` validates it with the rest of the overlay before any
mutation and passes each flag to local charts as `features.<name>`, so charts
and the CLI read one switch
([Live proof gates activation, not merge](docs/decisions/0077-live-proof-gates-activation-not-merge.md)).
The `ingress-agentgateway` flag, on in `local` and off in every other overlay, selects the platform Gateway's
GatewayClass: `kore` derives `gateway.className` (`istio` off, `agentgateway`
on) when rendering `kore-platform-config`.
The `gateway-class-change-release` flag, on in `local` and off in every other overlay, lets that reconcile
delete and recreate the platform Gateway when its class changes, with a brief
ingress outage; with it off the step does nothing.
The `gateway-rollback-order` flag, on in `local` and off in every other overlay, moves the refusal of a
gated-off release that is still installed to after the components are reconciled,
so a rollback can re-render `kore-platform-config` first; with it off the refusal
stays up front.
The `agentgateway-mesh-enrollment` flag, on in `local` and off in every other overlay, applies only with
the agentgateway class: it labels the `kore-gateway` data-plane pod
`istio.io/dataplane-mode: ambient` and adds a `PeerAuthentication` that is
permissive on the gateway's listener port only; with it off, or under the Istio
class, the render is unchanged.
The `registry-tag-pruning` flag, off in every overlay, lets `kore local up`
delete per-run image tags older than seven days from the local registry and
collect garbage; it turns on registry delete support in the `oci-registry` chart
([Worktrees sharing a cluster share its locks, tags and forward](docs/domains/local-environment/decisions/0094-worktrees-sharing-a-cluster-share-its-locks-tags-and-forward.md)).

A Helm or local-chart catalog component may set `featureFlag: <name>` to be
gated by one of these flags; validation rejects it on a manifest component. Validation fails, naming the component, when the environment does not
declare the flag in `features:` (set it `false` to keep the component off), or
when an enabled component depends on a gated-off one. A gated-off component is
validated, pinned and rendered like any other, but `kore local up` and
`kore platform up` install nothing for it, and `kore platform status` reports it
as `gated-off` without failing. If a flag is turned off after the component
was installed, status reports it `degraded` with the fix in its detail, and
`up` fails fast until the release is removed or the flag is turned back on.
`kore platform uninstall <component> --environment <name>` names the release
and the context it would remove and removes nothing; `--yes` removes it. Retained
data in its namespace also needs `--purge-data`, and a namespace shared with
another component is refused.

Kore records per-machine image digests under ignored `.kore/` state and keeps its
local-only signing key as the `kore-system/kore-local-signing-key` Secret, never
on disk; the key is destroyed with the cluster and regenerated by the next
`local up`, which also publishes its public half alone as the
`cosign-system/kore-local-signing-pub` Secret for Policy Controller. A `.kore/keys/local` directory from earlier versions is unused and
can be deleted. It does not edit the shared release image lock. Local signatures have no Rekor entry and are not release
signatures. For a state-preserving teardown, run `mise exec -- npm --prefix tools/kore run kore -- local down
--environment local`; this stops the cluster without uninstalling
releases or deleting data. Add `--prune` to explicitly destroy the cluster; it
refuses while retained data exists. Add `--purge-data` as well to purge that
retained data. `platform up` remains available when you want only platform
reconciliation. The local Gateway needs no tunnel: the k3d load balancer
maps host port 443 to it, bound to the loopback address `127.0.0.1` only, so
nothing on the network reaches it ([k3d publishes host ports on the loopback address](docs/domains/local-environment/decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md)).
Status, validate, and render are read-only. Mutations require an explicit
environment and use the configured kube context, never the current kubectl
context. Direct destruction requires `--yes`; retained claims additionally
require `--purge-data`. `local down --prune` destroys without purging; `local down --prune --purge-data` opts into both.

`kore app up` deploys only an image that release automation signed (`--image-lock <release images.lock.json>`);
a source build runs through `kore local up` ([Release-only `app up` and verified cleanup before resume](docs/domains/catalog-engine/decisions/0063-lifecycle-resume-and-release-only-app-up.md)).

`kore app up <name> --environment <name>` is refused, before anything is verified
or applied, until the application admission gate is open for the repository's
platform generation ([The application admission gate, closed at the end of the foundation](docs/domains/policy/decisions/0054-application-admission-gate-closed-at-foundation.md)).
`kore platform up` closes the gate first and opens it only after every component is
ready in that run, and the running platform images pass the image inventory
([Inventory running platform images before the gate opens](docs/domains/images/decisions/0056-platform-image-inventory.md): `audit` locally, `enforce`
in managed environments); `platform status` reports both. The refusal names the gate's state and
the remedy. The readiness manifest `infra/catalog/readiness.yaml` lists every
prerequisite the gate waits for, and each open or close records evidence in the
ConfigMap `kore-system/kore-platform-readiness`
([Platform readiness manifest, evidence, and the closing gate](docs/domains/catalog-engine/decisions/0067-platform-readiness-manifest-and-evidence.md)).
`kore platform gate-check --environment <name>` re-evaluates the manifest and closes
the gate, never opens it, when a prerequisite is unhealthy; running workloads are untouched.

`platform status` also lists cluster CRDs that no catalog component owns, or more than one,
as degraded; this is an audit and never fails `platform up`
([Own runtime-installed CRDs by API group, and audit them in status](docs/domains/catalog-engine/decisions/0057-runtime-crd-ownership.md)). CRDs in a group the
environment declares in `providerOwnedCRDGroups` (k3s's own on k3d) count as
provider-owned ([Environments declare the CRD groups their provider owns](docs/domains/catalog-engine/decisions/0088-provider-owned-crd-groups.md)).

`kore app down <name> --environment <name>` uninstalls only the workload release
(rerunning it is safe) and keeps the application's resources release and data.
It lists the retained claims and volumes that remain; a failed lookup is a
warning on stderr, not a failure. With `--json` it always prints
`{ "name": "...", "retained": [...] }` (plus `warnings` when a lookup failed),
with an empty list when nothing is retained.

### Local Gateway

The local Gateway answers on `https://kore.internal/` (or your route path)
from this machine only: the host port binds `127.0.0.1`, and a cluster created
before that binding is refused until it is recreated ([k3d publishes host ports on the loopback address](docs/domains/local-environment/decisions/0131-k3d-publishes-host-ports-on-the-loopback-address.md)).
Without the resolver file, `kore.internal` does not resolve; `kore dns install`
writes it.
The k3d load balancer maps host port `443` to the Gateway Service's node port
(30443), so no tunnel process is needed ([The k3d Gateway answers through a node port behind the load balancer](docs/domains/local-environment/decisions/0085-k3d-gateway-answers-through-a-node-port.md)).
`platform up` waits for the Gateway Service to publish the configured node
port before it reports the Gateway ready.

The local overlay also publishes the Gateway on `127.0.0.1:443`, the port names
resolve to, and the platform DNS on `127.0.0.1:1053`, over both TCP and UDP,
through the same load balancer (node port 31053 on the `kore-platform-dns`
Service in `kore-dns`). k3d fixes ports when it creates the cluster, so a
cluster created before these mappings existed fails the drift check with the
recreate instruction (`kore local down --prune`, then `kore local up`).
The `kore-dns` namespace is exempt from image enrollment so the DNS answers
before anything else
([Local names resolve through platform DNS and one loopback entry point](docs/domains/names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)).

For the local profile, the focused cluster lifecycle commands are:

```sh
mise exec -- npm --prefix tools/kore run kore -- cluster status --environment local
mise exec -- npm --prefix tools/kore run kore -- cluster stop --environment local
mise exec -- npm --prefix tools/kore run kore -- cluster destroy --environment local --yes --purge-data
```

`cluster destroy` is destructive. Omit `--purge-data` to preserve retained data;
the command will refuse to destroy a profile while retained data exists.
Retained data is every PersistentVolumeClaim or PostgreSQL instance labeled
`platform.kore.dev/retention=Retain`. The `oci-registry` image store is
rebuildable cache on `kore-standard`, so it never blocks a destroy.

### Leaving Minikube

Earlier versions ran the local environment on Minikube
([Run the local environment on k3d, not Minikube](docs/domains/local-environment/decisions/0076-k3d-replaces-minikube.md)). Kore no longer
supports it, and there is no migration: existing Minikube data is abandoned.
An overlay with `provider: minikube` is rejected at validation. Delete the old
profile once, by hand, when you no longer need it (Kore never does this for
you):

```sh
minikube delete -p kore-local
```

If you want the data first, export it from the Minikube version you ran it on,
then restore it into a fresh k3d profile with `kore data restore`.

### Export and restore retained data

```sh
mise exec -- npm --prefix tools/kore run kore -- data export --environment local
mise exec -- npm --prefix tools/kore run kore -- data restore --environment local --from <artifact>.sql.age --identity <your age key file>
```

`data export` dumps each retained CloudNativePG database with `pg_dump`,
encrypts the stream with `age` to every recipient the `.sops.yaml` rule for the
environment names (a comma-separated list, one public key per machine), and writes only ciphertext plus a manifest (SHA-256 of the
artifact, contents, environment, time) to the gitignored
`.kore/exports/<environment>/`. It fails while the recipient is still
`AGE-RECIPIENT-MUST-BE-CONFIGURED`. `cluster destroy` accepts an unreachable
profile only when such an export still matches its manifest.

`data restore` targets a fresh profile (`kore local up` first). It verifies the
digest, decrypts through `age --identity` (or `SOPS_AGE_KEY_FILE`; Kore never
reads the key), and refuses a database that already holds tables unless
`--overwrite-data --yes` replaces it. See
[Local export and restore of retained data](docs/domains/data-protection/decisions/0029-local-export-and-restore.md).

### Rotating registry credentials

Kore reuses the registry credentials it generated and never rotates them on its
own. After a suspected leak, rotate them explicitly:

```sh
mise exec -- npm --prefix tools/kore run kore -- registry rotate-credentials --environment local --yes
```

The command replaces both passwords and every enrolled namespace's
`kore-registry-read` Secret in an order that keeps admission reading signatures
(the proxy accepts the old and new read identity until the pull Secrets are
replaced), then waits until the proxy refuses the old passwords. It takes a few
minutes, prints no secret, and is safe to rerun after a failure. See
[Rotate the registry credentials with an ordered, resumable command](docs/domains/images/decisions/0055-registry-credential-rotation.md).

### Swapping the local signing key

The local profile trusts one cosign key. To replace it:

```sh
mise exec -- npm --prefix tools/kore run kore -- signer swap-key --environment local --yes
```

The command deletes the old key pair, generates a new one, and republishes only
the public key to Policy Controller, so the old key is never trusted beside the
new one. Images signed with the old key are denied until they are signed again
(`kore app up` signs again). Managed environments refuse: they trust release
identities, not a key. Safe to rerun after a failure. The opt-in live proof is
`npm --prefix tools/kore run test:live:signer`.

### Proving NetworkPolicy enforcement

The opt-in live proof asks whether the local cluster enforces Kubernetes
NetworkPolicy, for a namespace enrolled in the ambient mesh and one that is not.
It creates two throwaway namespaces per pair, deletes all four when it ends (also
after a failure), and changes no Kore resource:

```sh
mise exec -- npm --prefix tools/kore run test:live:network-policy
```

The run takes the live lock, so one live run at a time on the idle host. For each
pair a client in one namespace must connect to a server in the other before any
policy, be blocked under a default-deny policy, and connect again under an
explicit allow for one labelled client. The test fails with the observed outcome
per pair; the verdict is `enforced`, `not enforced`, or `mixed`. Record the verdict
and the cluster arguments on the issue it proves. It is never part of an ordinary
run.

### Storage classes

The `platform-storage` release defines two StorageClasses. Both allow volume
expansion; neither is a backup.

| Class           | Reclaim  | Use for                                                                                                                                                 |
| --------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kore-standard` | `Delete` | Disposable data (telemetry, caches, the registry image store). The volume is deleted with its claim. Claims label `platform.kore.dev/retention=Delete`. |
| `kore-retained` | `Retain` | Data to keep (databases). The volume survives claim deletion. Claims label `platform.kore.dev/retention=Retain`.                                        |

Gatekeeper audits that every claim declares one of those labels and that
`Retain` claims use `kore-retained`.

If a live run or platform attempt fails, destroy the explicit local
profile before retrying from a clean cluster:

```sh
mise exec -- npm --prefix tools/kore run kore -- cluster destroy --environment local --yes --purge-data
```

`kore validate --environment <name>` also checks that every application has
separate resources and workload charts with no provider-specific references.
For an environment that declares a `platformMirror` (`managed-example`), it also
checks that every approved platform image has a rewrite to that signed mirror at
its approved digest. It refuses a Gatekeeper constraint with no
`enforcementAction` (exit 1, before any cluster is touched), naming the file and
the fix: set `enforcementAction` to `deny`, `warn` or `dryrun` explicitly. A
missing action would mean deny with no audit stage, and a promotion record does
not stand in for it.
`kore validate` can also report warnings: findings that do not fail validation.
Human output prints each as a `warning:` line on stderr, and `--json` adds a
`warnings` array (omitted when empty). Warnings never change the exit status.
An environment overlay sets `exemptionCheck` to `audit` or `enforce`
(optional; unset reads as `audit`, as with `imageInventory`,
[Inventory running platform images before the gate opens](docs/domains/images/decisions/0056-platform-image-inventory.md)); `local` stays on
`audit`. The field is accepted and validated now; the exemption check that
consumes it is a later ticket under #613.
`kore validate --environment managed-example --platform-image-lock <file>`
additionally checks a release's `platform-images.lock.json` (attached to the
GitHub release as an asset) against the committed overlay and image policy
([Managed platform images from the mirror](docs/domains/images/decisions/0044-managed-platform-images-from-the-mirror.md)).
`kore validate --environment <name>` also checks each app record in
`infra/environments/<name>/services/`: the spec file `<service>.json` against the
Service schema of the platform-apis chart (read with `yq`, at the pinned
version), and the release file `<service>.release.json` against the
ServiceRelease schema. Only the release file carries image digests, the source
commit and flag state. An existing service's `organization` is immutable,
compared with `origin/main` or with `--record-base <ref>`; a base that does not
resolve is a warning, or a failure when the flag names it
([An app is a service with a two-file record in Kore and its source in its own repository](docs/decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md)).
Every Service registration in `infra/services/` must name `platform` as its
`organization`, or a lowercase suborg declared in every environment of its
`spec.environments`; `kore validate` refuses a registration that does not.

The catalog and environment files intentionally use JSON-compatible YAML. This
makes schema failures deterministic before any cluster mutation while remaining
valid YAML for Helm/Kubernetes tooling. See [`docs/index.md`](docs/index.md) for the plans and decisions behind the
lifecycle and capability contracts.

## Releases

Tags are cut by [release-please](https://github.com/googleapis/release-please)
from Conventional Commits. Each push to `main` updates a release pull request
(version bump in `version.txt`, `CHANGELOG.md`); merging it creates the `vX.Y.Z`
tag and GitHub release. A tag made with the default `GITHUB_TOKEN` starts no
workflow, and signing from `main` would give the identity `...@refs/heads/main`,
so the workflow's `dispatch` job re-runs `release.yaml` at the new tag. Only that
tag run signs. Maintainer setup: allow Actions to create pull requests
(Settings > Actions > General), and add the `github-actions` integration as a
bypass actor in the `v*` tag ruleset so it can create tags. Versions start at
0.1.0 (`feat` bumps the minor while below 1.0).

Running `release.yaml` at a `vX.Y.Z` tag (pushed, or by the dispatch above) runs `.github/workflows/release.yaml`, which builds the
reference image, pushes it to `ghcr.io/corekraft/kore/reference` (the `IMAGE`
variable in the workflow), signs the digest with keyless Cosign, verifies it
against the exact workflow-on-tag identity, and uploads an `images.lock.json`
artifact. To accept a release, copy the digest into `infra/catalog/images.lock.json`
and add the tag's subject
(`https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/vX.Y.Z`)
to the managed environment's `trust.subjects`; patterns are rejected. Protect `v*`
tags with a repository ruleset first: the workflow cannot configure that, and an
unprotected tag push mints a trusted signature. See
[The image trust authority](docs/domains/images/decisions/0028-image-trust-authority.md).

## Scans

`mise run scan` runs the pinned security and quality scans: TruffleHog (secrets
in history and tracked files), OSV-Scanner (npm lockfiles), Semgrep with the
committed rules in `infra/policies/semgrep`, actionlint and zizmor (workflows),
and hadolint (Dockerfiles). Run one with `mise run scan-secrets`, `scan-vulns`,
`scan-sast`, `scan-workflows`, or `scan-dockerfiles`. CI fails on any finding,
except the audit-mode Semgrep rules in `infra/policies/semgrep/kore-audit.yaml`
(`mise run scan-sast-audit`), which report and never fail.
The scans cover both npm packages, `tools/kore` and `tools/harness`. CI builds
`skills/bin/harness.mjs` (`mise run harness-build`); it is never committed
([The harness bundle is a build output, not a committed file](docs/domains/factory/decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md)).
See [Security and quality scans](docs/decisions/0030-security-and-quality-scans.md).

## Commands

Every mutating command appends to an operations journal at
`.kore/state/journal/<environment>.jsonl` (gitignored). The journal records the
command, each external process it ran (redacting secret-looking flag values,
never process input or environment), and the outcome. If the journal cannot be
written at the start, the mutation does not run. Run `kore journal` to see
recent operations and any that were interrupted.

Run `kore --help` for every flag; the usage text in `tools/kore/src/cli/usage.ts`
is the source of truth.

`kore local fetch-lock --output <file> [--commit <sha>]` is read-only: it writes the main chart lock of a commit (default: the checkout's HEAD) from its `charts-main` artifact, which is kept 30 days, to the path you name, so a local proof can pass it to `--platform-chart-lock`. It names the cause and the fix when the artifact has expired or is missing, or when `gh` is not signed in. `--require-fresh-lock` still gates the proof. A managed environment refuses this lock: `platform up` takes only the `platform-charts.lock.json` attached to a release.

`kore platform render --offline` may take the same `--platform-chart-lock` and `--platform-template-lock` as `platform up`. With neither, the render is unchanged. `harness proof rehearse` fetches both locks itself, main's chart lock with `kore local fetch-lock` and the latest release's template lock with `gh release download`, passes them to every render, and refuses when either cannot be obtained; a given lock is composed as `platform up` composes it. Making the locks required is a later contract step.

`kore platform digest-pr --tag <vX.Y.Z> --environment local` is read-only and shadow: with `golden-path-digest-pr` on it reads the six lock assets of that release with `gh`, checks that each is signed by release automation at its tag, and prints the pull request body that records each asset's sha256 and signer. It opens no pull request. With the flag off, which is the default, it refuses before it reads anything.

| Command                  | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kore doctor`            | Checks pinned tools and prerequisites. Read-only.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `kore validate`          | Validates catalogs, environments, and release ordering. Read-only.                                                                                                                                                                                                                                                                                                                                                                                       |
| `kore status`            | Reports each Organization and Service claim's readiness, behind the platform-organization-service-apis flag. Read-only.                                                                                                                                                                                                                                                                                                                                  |
| `kore cluster`           | Starts, stops, destroys, or reports the k3d cluster.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `kore platform`          | Bootstraps, reconciles, stops, destroys, renders, or reports platform releases.                                                                                                                                                                                                                                                                                                                                                                          |
| `kore app`               | Deploys, removes, or reports one application's resources and workload releases.                                                                                                                                                                                                                                                                                                                                                                          |
| `kore backup`            | Prunes past-retention backups of an environment as the controller, with consent on a terminal, copies the stage ledger read from stdin with the write-only credential, or prints the backup job's write-only policy. Dark-launched behind `database-backups`.                                                                                                                                                                                            |
| `kore data`              | Exports retained CloudNativePG data as an age-encrypted, digest-manifested artifact, restores it into a fresh profile, or takes a backup on demand with `kore data backup`.                                                                                                                                                                                                                                                                              |
| `kore local`             | Brings the whole local environment up or down (`--prune` destroys it; `--prune --purge-data` also purges retained data). `local lock-check --platform-chart-lock <file>` is read-only: it compares the lock with the charts the checkout packages to and exits 1 on drift, and `local up --require-fresh-lock` refuses on the same drift (otherwise it warns).                                                                                           |
| `kore registry`          | Rotates the registry's push and read passwords and the enrolled pull Secrets (`rotate-credentials --yes`).                                                                                                                                                                                                                                                                                                                                               |
| `kore signer`            | Swaps the local cosign signing key and republishes only the public key to Policy Controller (`swap-key --yes`).                                                                                                                                                                                                                                                                                                                                          |
| `kore secrets`           | Syncs local secrets, including the generated API token, into the cluster.                                                                                                                                                                                                                                                                                                                                                                                |
| `kore trust`             | Installs the local certificate authority before the Gateway is configured.                                                                                                                                                                                                                                                                                                                                                                               |
| `kore dns`               | Writes or removes the host resolver file for the platform domain, pointing it at the platform DNS on loopback ([Local names resolve through platform DNS and one loopback entry point](docs/domains/names-certificates/decisions/0132-local-names-resolve-through-platform-dns-and-one-loopback-entry-point.md)). Asks before `sudo` unless `--yes`; `kore local up` runs the install itself, on a terminal; `uninstall` removes only a file kore wrote. |
| `kore relay`             | Starts the judge of one open pull request, `kore relay judge --pr <number>`, as one harness session named `judge-<number>`, once a comment whose first line is `Runtime proof of head <40 hex>` names its head. Refuses a pull request without that proof. Starts no environment.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `kore ops`               | Offline checks: dependency inventory and integrity, recovery objectives, upgrade from the previous release, CRD safety. Read-only.                                                                                                                                                                                                                                                                                                                       |
| `kore policy`            | Records audit evidence, promotes one Gatekeeper constraint from dryrun to deny on clean evidence, or rolls it back. Edits the repository only.                                                                                                                                                                                                                                                                                                           |
| `kore journal`           | Lists recent mutating operations and flags interrupted ones. Read-only.                                                                                                                                                                                                                                                                                                                                                                                  |
| `kore eval`              | Runs the deterministic evals on one application repository directory (its `flags.yaml`, safety pattern and version reuse), with git and no network; prints a JSON verdict and, on a pass only, the attestation payloads. Read-only; exits 1 on a failing verdict.                                                                                                                                                                                        |
| `kore app-check`         | Runs the checks of an application pull request: the plaintext scan of `kore eval` over every tracked file, and the safety-pattern check of each commit against its own parent. Exits 1 on a finding, naming the file and line or the commit.                                                                                                                                                                                                             |
| `kore lanes-proof`       | Runs the real Lanes at the checkout's commit in Docker Compose: `up` builds its image, starts PostgreSQL, the identity mock and the GitHub mock, runs the migration, starts Lanes and waits for `/health`; `token [--run <run name>] --scopes <list>` prints a token of the identity mock that Lanes accepts, of that run when `--run` is given; `down` removes the containers, network and volumes of the plain run, and its images unless a named run is still up; while one is up it keeps the images and exits with an error that names that run; `up --beside` starts one more named run on host ports that Docker picks; `down <run name>` removes the containers, network and volumes of that one named run and keeps the images. It touches no cluster and needs Docker. |
| `kore n1`                | Runs the N-1 check of one range: ends at once when it adds no migration, else applies them to a scratch database and runs the previous release's suite. Exits 1 on a failure.                                                                                                                                                                                                                                                                            |
| `kore images`            | `lock` verifies a Service's two CI-signed app images at the given digests and records them in the environment's app image lock. Refuses unless `golden-path-app-images` and `app-image-trust` are both on. Builds, signs and pushes nothing.                                                                                                                                                                                                             |
| `kore service`           | Reports the attachment status of one service, one row for each product and environment. Read-only; behind the `kore-api-attachment` flag, which is off in every environment.                                                                                                                                                                                                                                                                             |
| `kore ticket-work`       | Posts one ticket to the work of an agent sandbox on agent-runtime and prints its state, code and digest. Signs the person in with a device grant and stores no token.                                                                                                                                                                                                                                                                                    |
| `kore ticket-work-close` | Posts the close of one ticket of an agent sandbox on agent-runtime, so that the sandbox takes the next ticket, and prints the state, code and digest of the closed ticket. Signs the person in with a device grant and stores no token.                                                                                                                                                                                                                  |
| `kore consent-stop`      | Stops one consent by its number, so that its named client gives no more tickets under it. Signs the person in with a device grant and holds no token. It stays stopped.                                                                                                                                                                                                                                                                                  |
| `kore ticket-result`     | `unpack` checks a result file and unpacks it into a new worktree after a secret scan, and makes no commit. `commit` commits the reviewed files when the digest matches, and returns the commit of an earlier identical run.                                                                                                                                                                                                                              |

`kore delivery-pass` decides one delivery pass for one app from its facts file, passed with `--input <facts.json>`, and prints the decision as JSON. It is read-only: it runs no command, pushes, merges and writes no file. The facts file is one JSON object with `app`, `queueItems`, `queueState`, `pullRequest`, the optional `flagState` and `revert`, and `facts`, the answers each check reads, such as `registryHolds` and `signature`. Each part reports `skipped` while its flag is off, and the command reads no network or cluster.

`kore relay` runs with `kore relay run --goal <issue> --owner <login> [--limit <n>]`, and it reads the slices of one goal each minute. It starts one writer turn, through `session spawn` on `claude-haiku-5-5`, for each free slice, within `--limit` live terminals (default 8). It closes no issue, and it prints each tick as JSON.

`kore app-secret` refuses to write anything. An application secret never enters git, not even encrypted, and the secrets API has no route yet, so no other way to enter one exists. It names the runbook and touches nothing. See [Enter an application secret](docs/domains/secrets/runbooks/enter-an-application-secret.md).

`kore app-images` is read-only; pass it the application directory. It validates an application's `VERSION` (its semver) and `images.json` (the images its platform workflow builds, evaluates and signs) and prints the plan as JSON. It exits 1 and names every problem it finds, so the workflow builds only what is declared ([App images are trusted by the platform workflow's identity and three attestations](docs/domains/images/decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md)).
