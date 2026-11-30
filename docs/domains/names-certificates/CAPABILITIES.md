---
status: active
summary: The capabilities Names and certificates offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the platform DNS, ACME, route records, the Cloudflare zone and the run-time domain wait on #2633's decision.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: local-ca-trust,
      title: The local CA trusted on the host and in the cluster by an explicit kore trust install,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: kore trust install has set up host trust and the local issuer since ADR 0013 (2026-09-30), before ADR 0077 put changes behind flags; it changes the developer's machine only when the operator runs it",
      products: [names-certificates, local-environment, name-serving],
      items: [],
      decided-by: [13, 6],
      environments: {},
    },
    {
      id: local-gateway-certificate,
      title: The platform Gateway's certificate issued in its own release before the Gateway waits,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: the kore-local-tls release has run since ADR 0013 (2026-09-30), before ADR 0077 put changes behind flags; the Gateway cannot be Programmed without it",
      products:
        [names-certificates, name-serving, local-environment, catalog-engine],
      items: [],
      decided-by: [13],
      environments: {},
    },
    {
      id: in-cluster-ca,
      title: An internal root CA that cert-manager creates inside the vps cluster under local's issuer names,
      status: decided,
      flag: in-cluster-ca,
      products: [names-certificates, host-node, name-serving, names-on-vps],
      items: [],
      decided-by: [142],
      environments: {},
    },
    {
      id: organization-zones,
      title: Each organization's default and internal zones under its environment's platform domain,
      status: decided,
      flag: none,
      flag-reason: "A derivation from the environment's one platform field that every chart reads; what renders from a zone is gated by its readers' flags, platform-organization-service-apis and platform-hostname-ownership",
      products:
        [
          names-certificates,
          name-serving,
          suborgs,
          suborg-sandbox,
          names-on-vps,
        ],
      items: [2554, 1629],
      decided-by: [42],
      environments: {},
    },
    {
      id: default-host-certificate,
      title: A certificate for each delivered service's default host from the environment's issuer,
      status: decided,
      flag: none,
      flag-reason: "Rides App release pipeline's delivery path, which platform-argocd-delivery gates: the workload chart renders no Certificate unless the delivery ApplicationSet sets ingress.host, so no second flag guards it",
      products:
        [
          names-certificates,
          name-serving,
          golden-path,
          app-release,
          ship-an-app,
        ],
      items: [2553],
      decided-by: [42, 6],
      environments: {},
    },
    {
      id: local-platform-domain,
      title: The local platform domain is kore.internal with one host entry point on 443 and no kore.local alias,
      status: decided,
      flag: none,
      flag-reason: "One overlay value, platform.domain, moved by an expand (#1684) and a contract (#1217), each proven live (#1686, #1216); no flag guards a domain name, and the resolver and entry point it relies on ride platform-dns, ADR 0132's flag",
      products: [names-certificates, local-environment, name-serving, images],
      items: [1217, 1686, 1216],
      decided-by: [175, 176],
      environments: {},
    },
  ]
---

# Names and certificates capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

## local-ca-trust

`kore trust install --environment local` is the one trust-changing step for
local. It runs `mkcert -install` when the mkcert root is not yet trusted on the
developer's machine, copies the root into the cluster as
`cert-manager/kore-local-ca-key-pair`, and applies the `kore-local-ca`
ClusterIssuer that signs with it (`tools/kore/src/security/trust.ts`). It
refuses any environment that is not a local k3d one. Before a run waits on a
certificate, the issuer preflight (`readiness-issuer.ts`) checks the
ClusterIssuer is Ready; a missing one names `kore trust install`.

- **Decided by**
  [ADR 0013](../../decisions/0013-local-tls-before-gateway.md#decision)
  (accepted): "Host trust and the local issuer are set up by an explicit,
  trust-changing `kore trust install --environment local` operation", and
  [ADR 0006](../../decisions/0006-istio-ambient-gateway-api.md#decision)
  (accepted, platform-wide): "Locally it uses a CA established with mkcert".
- **Flag:** none. It is older than flags, and it changes the developer's
  machine only when the operator runs it.
- **Products:** Names and certificates itself; Local environment, whose
  `kore local up` needs the issuer; Name serving, whose listener presents a
  certificate it signs.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## local-gateway-certificate

The `kore-local-tls` release, the `platform-certificate` chart, renders the
Gateway's `Certificate` for the platform host from `issuer.name`. Its
readiness waits until the Certificate is Ready and its Secret holds `tls.crt`
and `tls.key`, and prints neither. `kore-platform-config` depends on
`kore-local-tls` in the catalog, so the Gateway is created only after its
certificate exists. The opt-in proof (`npm run test:live:gateway`,
`gateway-proof.ts`) checks the Gateway, the certificate and the Secret
together.

- **Decided by**
  [ADR 0013](../../decisions/0013-local-tls-before-gateway.md#decision)
  (accepted): "The certificate has its own catalog release, `kore-local-tls`"
  and "`kore-platform-config` depends on `kore-local-tls`".
- **Flag:** none. The release is older than flags, and the Gateway cannot be
  Programmed without it.
- **Products:** Names and certificates itself; Name serving, whose Gateway
  presents it; Local environment; the catalog engine, which orders the two
  releases.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## in-cluster-ca

With `in-cluster-ca` on, the `platform-certificate` chart renders a
`SelfSigned` ClusterIssuer (`kore-local-selfsigned`), a CA Certificate
`kore-local-ca` in the `cert-manager` namespace (ECDSA P-256, ten years, key
rotation `Never`) whose Secret is `kore-local-ca-key-pair`, and the
`kore-local-ca` ClusterIssuer that signs with it. The names match local's, so
every chart that defaults to `kore-local-ca` works unchanged. `kore validate`
refuses the flag on a k3d environment, where `kore trust install` already owns
the issuer.

- **Decided by**
  [ADR 0142](../host-node/decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision)
  (accepted): "The CA is made by cert-manager in the cluster, so its key never
  leaves it." ADR 0142 is Host and node's ADR (`classification.yaml`); the chart
  it renders is this domain's.
- **Flag:** `in-cluster-ca`, an environment flag that applies to vps and
  managed-example, off in both. It never retires.
- **Products:** Names and certificates itself; Host and node, whose vps
  overlay turns it on; Name serving, whose Gateways present what it signs;
  Names serve on vps.
- **Items:** none open. #1673 (a sandbox suborg's internal certificate from
  the in-cluster CA) is Name serving's.
- **Environments:** none activated.

## organization-zones

Every organization has a default zone, `<organizationId>.<platform domain>`,
and an internal zone, `<organizationId>.<internal domain>`. The platform domain
is the environment's one `platform.domain` field; the internal domain is the
platform domain on a one-domain platform and `internal.<platform domain>` with
an external Gateway (`tools/kore/src/config/platform-domain.ts`). The
`Organization` object's `spec.zone` defaults to the default zone, and a suborg
states its internal zone in its record, which `internal-zone.ts` checks in
`kore validate`. Name serving's default host and hostname-ownership audit read
these zones.

Decided and not built: organizations bringing their own domains by
delegation, the `Organization` API's delegation check, the seven-day grace for
a lapsed delegation, and the platform domain on the Public Suffix List before
outside tenants are admitted. ADR 0163 (`proposed`) retires delegation for vps;
#2633 asks.

- **Decided by**
  [ADR 0042](../../decisions/0042-organization-domains-by-delegation.md#decision)
  (accepted): "Every organization gets one default zone", and its refinement by
  spec #1612 (#1629): "every organization also owns an internal zone".
- **Flag:** none. The zones are a derivation every chart reads; what renders
  from them is gated by their readers' flags, `platform-organization-service-apis`
  and `platform-hostname-ownership`.
- **Products:** Names and certificates itself; Name serving, whose
  `service-default-hostname` and `hostname-ownership-audit` read the zones
  (#2554); Suborg tenancy, whose Organization API holds them; A suborg is a
  safe sandbox; Names serve on vps.
- **Items:** #2554 (Name serving's request for this capability, answered by
  this list) and #1629 (the internal zone, closed).
- **Environments:** none activated; it has no flag.

## default-host-certificate

A delivered service's default host, `<service>.<organization>.<platform domain>`,
gets a cert-manager `Certificate` named `<service>-tls`, for that one host,
from the ClusterIssuer the delivery hands the chart (`kore-local-ca` by
default). The golden-path workload chart's `templates/ingress.yaml` renders it
today, beside Name serving's Gateway and route; #2553 moves it into a template
this domain owns, rendering the same object.

- **Decided by**
  [ADR 0042](../../decisions/0042-organization-domains-by-delegation.md#consequences)
  (accepted): "Every new service gets DNS and a certificate without a manual
  DNS change by the organization", and
  [ADR 0006](../../decisions/0006-istio-ambient-gateway-api.md#decision)
  (accepted, platform-wide): "cert-manager provides the `Certificate` contract
  everywhere".
- **Flag:** none. It rides `platform-argocd-delivery`, App release pipeline's
  flag: nothing renders without `ingress.host`, which only the ApplicationSet
  sets.
- **Products:** Names and certificates itself; Name serving, whose
  `service-default-hostname` listener presents it; Golden-path app kit, whose
  chart holds the template; App release pipeline, whose ApplicationSet sets
  the host; Ship an app from push to flag-on.
- **Items:** #2553 (split the certificate out of `ingress.yaml`).
- **Environments:** none activated; it has no flag.

## local-platform-domain

The local overlay declares `platform.domain: kore.internal` and no
`platform.deprecatedAlias`; an overlay that still declares the alias fails
validation, naming the field. Local service names are
`<service>.platform.kore.internal`. `kore dns install` writes one resolver file,
for `kore.internal`. The host reaches the platform Gateway on 443 through one
constant, `gatewayEntryPort`, and no 8443 mapping is published. The release
lock keeps `registry.kore.local:30500`, which only a release moves.

- **Decided by**
  [ADR 0175](../../decisions/0175-the-local-domain-is-kore-internal-and-kore-local-stays-a-deprecated-alias.md#decision)
  (accepted), the expand step, and
  [ADR 0176](../../decisions/0176-the-kore-local-listener-and-the-8443-mapping-are-removed.md#decision)
  (accepted), the contract step.
- **Flag:** none. One overlay value moved by an expand (#1684) and a contract
  (#1217), each proven live (#1686, #1216). The resolver and the 443 entry
  point ride `platform-dns`, ADR 0132's flag, on in local after idea 0051.
- **Products:** Names and certificates itself; Local environment, whose
  overlay and k3d mappings carry it; Name serving, whose listeners carry the
  name; Images, whose registry name derives from it.
- **Items:** #1217 (the contract), #1686 (the expand step's live proof) and
  #1216 (the 8443 migration's live run), all closed.
- **Environments:** none activated; it has no flag.

## Not yet a capability

These are built or planned, but rest on ADRs 0132, 0135, 0157, 0158 and 0161
to 0164, all `proposed`. A capability enters this list only once an accepted
ADR or a closed decision item decides it; #2633 asks for that decision.

- **Platform DNS and the host resolver** (ADR 0132), and **pods resolving
  platform names and trusting the local CA** (ADR 0135). Built behind
  `platform-dns`, on in local after idea 0051's live run (#1210).
- **Internal names on the vps tailnet by split DNS** (ADR 0158). #1645.
- **ACME certificates: DNS-01 wildcards per suborg and HTTP-01 per foreign
  name** (ADRs 0157, 0161). Built behind `acme-dns01` and `acme-issuers`, off
  everywhere. #1624, #1640, #1678.
- **Route records by external-dns** (ADR 0162). Built behind `external-dns`,
  off everywhere. #1625.
- **One Cloudflare zone with fixed records in OpenTofu, and the registration
  expiry check** (ADR 0163). The `cloudflare` stack and the owner's token
  wizard are built; `domain-expiry-alert` is off. #1622, #2067, #1623.
- **The platform domain as a run-time value** (ADR 0164). Built in
  `run-time-domain.ts` and `run-time.ts`.
