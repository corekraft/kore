---
status: active
summary: Host and node keeps the rented vps host and its one k3s node as desired state, converged by an Ansible playbook over the tailnet, with the vps overlay pointing kore at that node as a managed cluster and the node trusting the in-cluster registry; the maintenance window, windowed k3s upgrades, kubelet reserves, the capacity budget, the agents VM's OOM priority, the rehearsal k3s, the port table and the interim backup target wait on #2594's decision on ADRs 0151 and 0152 and on their neighbours' ADRs.
last-verified: 2026-11-29
owns:
  [
    "docs/domains/host-node/**",
    "docs/operations/resource-budgets.md",
    "infra/hosts/**",
    "infra/tofu/stacks/tailnet/main.tf",
    "infra/tofu/stacks/tailnet/versions.tf",
    "infra/tofu/stacks/tailnet/README.md",
    "infra/tofu/stacks/tailnet/.terraform.lock.hcl",
    "infra/environments/vps/environment.yaml",
    "tools/kore/src/config/k3s-pin*",
    "tools/kore/src/config/kubelet-settings*",
    "tools/kore/src/config/node-capacity*",
    "tools/kore/src/config/capacity-fit*",
    "tools/kore/src/platform/platform-requests*",
    "tools/kore/src/platform/preflight-host*",
    "tools/kore/src/platform/capacity-status*",
    "tools/kore/integration/config/node-capacity-overlays.spec.ts",
    "tools/kore/integration/config/vps-agents-*.spec.ts",
    "tools/kore/integration/config/vps-base-reboot-notifier.spec.ts",
    "tools/kore/integration/config/vps-environment.spec.ts",
    "tools/kore/integration/config/vps-host-ports.spec.ts",
    "tools/kore/integration/config/vps-k3s-*.spec.ts",
    "tools/kore/integration/platform/platform.status-capacity.spec.ts",
    "tools/*/integration/contracts/host-node/**",
  ]
---

# Host and node

Kore needs a machine bigger than a laptop: one rented server that runs the
agents' VM and a persistent, single-node k3s that converges from git
([ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#context)).
Host and node is the domain that keeps that host and its node as desired state.
Ansible converges the host's packages, firewall, sshd, Tailscale, Incus and
k3s. The vps overlay points kore at the node it installs. Every outage the host
needs is meant to happen inside one maintenance window, and every byte of
memory on the node is meant to go first to the cluster.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Decided by accepted ADRs, each with its capability id:

- **The host converged from the repository** (`vps-host-playbook`). One
  Ansible playbook, `infra/hosts/vps/site.yaml`, is the source of truth for
  `kore-vps` and the agents VM on it. `mise run vps-check` shows the diff and
  changes nothing; `mise run vps-apply` converges. `ansible-core` and
  `ansible-lint` are pinned in `.mise.toml`, and only `ansible.builtin` modules
  are used
  ([ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision)).
- **The tailnet as the only way in** (`tailnet-only-host-access`). The
  firewall owns one nftables table, `kore_host`, which drops inbound traffic
  except loopback, replies, the tailnet, Tailscale's WireGuard port, ICMP and
  DHCP replies. It never flushes the ruleset. A newly applied firewall arms a
  timer that removes it unless the playbook reconnects. The playbook refuses
  to close public SSH until the host is signed in to the tailnet. The
  tailnet's access policy and machine tags are OpenTofu's, in
  `infra/tofu/stacks/tailnet` (ADR 0141). The tailnet's DNS is not this
  domain's: Names and certificates owns it.
- **One k3s node** (`single-node-k3s`). The `k3s` role installs a single-node
  k3s at a pinned version, with the SQLite datastore, Traefik and servicelb
  disabled, `local-path` as the default storage class, its data on its own
  volume, its API on the tailnet only, and CPU and IO weight over the agents
  VM. It writes the controller's kubeconfig with the context `kore-vps`
  (ADR 0141;
  [ADR 0142](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#context)).
- **The agents VM** (`agents-vm`). The `incus` role runs `kore-agents`, an
  Incus VM on the private bridge `incusbr0`, capped at 40 GiB. The playbook's
  second play converges it with the tools agent panes run (ADR 0141, "later
  Incus").
- **The vps overlay as a managed cluster** (`vps-managed-overlay`).
  `infra/environments/vps` targets the node Ansible installed: provider
  `managed`, cluster driver `external`, the context `kore-vps`, a declared
  share of 4 CPUs, 20 GiB and a 300 GiB data volume, an in-cluster registry on
  a pinned ClusterIP, and every flag off. `mise run validate` checks it in CI
  (ADR 0142).
- **The node trusts the in-cluster registry** (`node-registry-ca-trust`).
  Behind `k3s-registry-trust`, the `k3s` role reads only the registry's public
  `ca.crt` from its TLS Secret with the controller's kubeconfig, writes it and
  `registries.yaml`, and restarts k3s only when one of them changed. It
  refuses a value holding a private key, and skips with a message while the
  registry is not deployed
  ([ADR 0142](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#consequences)).

Decided in ADRs that are still `proposed`, so none of these is a capability
yet: a capability enters `CAPABILITIES.md` only once it is decided (ADR 0193,
Refinements of 2026-11-29). #2594 asks for the decision on
[ADR 0151](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md)
and
[ADR 0152](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md),
and on the one maintenance window's day and hour, which the owner answered on #2594 as every Sunday at 03:00 UTC. Much of it is built behind
flags that are off everywhere, and
[CAPABILITIES.md](CAPABILITIES.md#not-yet-a-capability) lists each with its
items.

- **Host changes under the cluster's safety patterns.** A no-behaviour-change
  host change is proven by a check-mode run showing `changed=0`, which the vps
  preflight of `kore platform up` reads (`preflight-host.ts`). A behaviour
  change reads its flag from the vps overlay (ADR 0151).
- **One maintenance window, and k3s upgrades only inside it.** The window is
  repository data in the vps inventory. A k3s upgrade moves one minor version
  through the Ansible pin, after a datastore snapshot, restarting k3s in place
  and never draining, behind `k3s-upgrade-window` (ADR 0151, #1500). The pin
  and the overlay's `kubernetesVersion` must agree (`k3s-pin.ts`).
- **Kernel reboots inside the window.** A reboot runs only when one is
  required, inside the window (ADR 0151). ADR 0151 has unattended-upgrades
  reboot by itself. The base role as built, #1480's settled point 11 and
  #1539 have it never reboot, and an Ansible-run playbook reboot in the
  window instead. #2594 asks to refine ADR 0151 to the second. #1539 is an
  integration ticket of Host maintenance with no hand that #2303 splits.
- **Eviction before OOM.** The kubelet's reserves, eviction floor, image
  garbage collection and graceful shutdown are written into the k3s config
  from the overlay, behind `k3s-kubelet-reserves` (ADR 0152, #1537), from the
  measurement on kore-vps (#1542).
- **Memory favours the cluster.** The agents VM carries an Incus OOM priority,
  so the kernel takes it before a pod (ADR 0152, #1538).
- **The capacity budget.** Allocatable, less the platform's own pod requests,
  of which the suborg quotas together may commit 80 percent. The verdict
  refuses to judge while a platform pod has no request (ADR 0152;
  `node-capacity.ts`, `capacity-fit.ts`, `platform-requests.ts`).
- **A rehearsal k3s.** The same role and pin in an Incus VM, built only while
  rehearsing, sized by shrinking the agents VM (ADR 0147, `proposed`, #1506).
- **One port table.** The host publishes each Gateway and the platform DNS
  from one table, drops every other node port that arrives off the tailnet,
  and publishes its addresses to the cluster without writing them to the
  repository, behind `host-published-ports`
  ([ADR 0160](../name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md),
  `proposed`, Name serving's; #1628, #1632).
- **The interim backup target.** A pinned SeaweedFS in its own Incus
  container on the host, outside k3s
  ([ADR 0155](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md),
  `proposed`, Data protection and recovery's; #1668).

## What it does not offer

- **Installing the operating system or signing in to the tailnet.** Not
  offered: the provider's OS install and partitioning, and the approval of
  `tailscale up`, stay manual
  ([ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision),
  Two steps stay manual).
- **Creating the cluster from kore.** Not offered: Ansible installs and owns
  the vps k3s, and kore only deploys to it, so the overlay's cluster driver is
  `external`
  ([ADR 0142](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision)).
- **A second node or a highly available control plane.** Not offered today;
  it would come as a filed capability request. The vps cluster is one node
  with a SQLite datastore (ADR 0142).
- **Draining the node.** Not offered today; it would come as a filed
  capability request. A single node cannot drain past a disruption budget, so
  host maintenance restarts in place (ADR 0151 and
  [ADR 0153](../platform-releases/decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md),
  both `proposed`).
- **A k3s upgrade that skips a minor version, or that runs by itself.** Not
  offered today; it would come as a filed capability request. The one path
  planned is the Ansible pin, one minor at a time, in the window (ADR 0151).
- **Cgroup memory protection for pods.** Not offered today; it would come as
  a filed capability request. Pods are protected by their sizing and by the
  agents VM's OOM priority (ADR 0152, #1538).
- **Off-host storage.** Not offered today; it would come as a filed capability
  request. The interim target shares the host's RAID1, and the off-host
  provider is the owner's purchase (#2115), which Data protection and
  recovery's target declares.
- **Any address of the host in the repository.** Not offered: the inventory
  carries the tailnet name only, because the repository is public
  ([ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#consequences)).

## Next to other domains

- **Secrets** owns the rule for the OpenBao static seal key (ADR 0168,
  `proposed`). This domain owns the `openbao` host role that places it, built
  in #1591 at Secrets' request (context map, Who asks whom).
- **Images** owns the in-cluster registry, its chart's CA
  ([ADR 0058](../images/decisions/0058-registry-transport-tls.md)) and the
  controller's forward to it over the tailnet
  ([ADR 0143](../images/decisions/0143-the-controller-reaches-a-managed-registry-through-a-forward-over-the-tailnet.md)).
  This domain installs that CA on the node (`node-registry-ca-trust`).
- **Names and certificates** owns the in-cluster CA that ADR 0142's
  `in-cluster-ca` flag renders (the `platform-certificate` chart) and the
  platform DNS that reads the host-address ConfigMap (#1645). This domain
  publishes the DNS node port on the tailnet address and writes the
  ConfigMap.
- **Names and certificates** also owns the tailnet's DNS: the split DNS
  that sends the internal zone to the platform DNS
  ([ADR 0158](../names-certificates/decisions/0158-internal-names-resolve-through-the-platform-dns-on-the-tailnet-by-split-dns.md),
  accepted on #2633), and any DNS resource that lands in the tailnet OpenTofu stack,
  which ADR 0141 names as a later account-level item ("later DNS"). Such a
  resource goes in its own file in the stack, which this charter does not
  claim; this domain keeps only the access policy and the machine tags.
- **Name serving** owns the Gateways, their node ports in the overlay and
  ADR 0160. This domain owns the port table, the forward-path rule and the
  host addresses that publish them (#1628), and the check that the overlay
  agrees with the table (#1632).
- **Platform releases** sizes the platform's pods from the vps measurement and
  owns the data-path QoS and priority flags (#2526, #1597). This domain owns
  the budget those requests are subtracted from and the verdict over them
  (`platform-requests.ts`), and the measurement (#1542). Rollback through the
  release owner and "host maintenance never drains" are its ADR 0153.
- **Suborg tenancy** owns each suborg's ResourceQuota and LimitRange, the
  worst-case surge render behind `app-sizing` (`config/app-sizing*`), and the
  rules across records (`config/cross-file-rules*`), under ADR 0165. This
  domain owns the budget the quotas together must fit (`capacity-fit.ts`).
- **Data protection and recovery** owns the backup target's declaration, its
  kind and its credentials (ADR 0155). This domain runs the interim target on
  the host (#1668), at its request.
- **Signals and alerts** owns the vps disk and volume alerts
  (`values/prometheus-disk-alerts.yaml`) that watch the node's volume.
- **Telemetry** owns host telemetry sent by name
  ([ADR 0146](../telemetry/decisions/0146-the-otlp-port-forward-is-retired-host-telemetry-is-sent-by-name.md))
  and the vps observability values.
- **Factory delivery loop** runs its panes on the agents VM and owns the
  harness's host load, pressure and lease modules. This domain provisions the
  VM and installs the lane tooling into it (`agents` role, #2180).
- **Local environment** owns k3d and `kore local up`, and the capacity of the
  machine it runs on (#1133).
- **Evidence and activation** owns outcomes, clearances and flag activation;
  every host flag here turns on through it. The vps proof slot is
  [ADR 0194](../../decisions/0194-live-proofs-run-on-kore-vps-top-outcomes-first.md)'s.
- **The Kore CLI** owns the overlay readers (`config/overlay-*`) that call the
  k3s pin check, and the environment schema `infra/environments/schema.json`
  that holds the overlay's fields.
- **The catalog engine** owns the readiness checks that decide a node and its
  releases are Ready after a restart.
- **The platform owner** holds `.mise.toml`, which pins the Ansible tools and
  defines `vps-lint`, `vps-check` and `vps-apply`.
- **Host maintenance with no hand** proves a reboot in the window brings every
  release back to Ready: the cold-boot drill (#1545), the k3s restart drill
  (#1544) and the kernel reboot playbook (#1539). It files its requests here.
- **Rebuild the box** rebuilds the platform on a rehearsal k3s (#1672), which
  needs #1506, and follows the host's rebuild steps in
  `infra/hosts/vps/README.md`
  ([ADR 0156](../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md),
  `proposed`).
- **Names serve on vps** needs the host's published ports (#1628).

## Invariants

- **Ansible owns the host; nothing else does.** OpenTofu owns account-level
  state such as the tailnet policy, and kore and Argo CD own what runs in the
  cluster
  ([Platform principles](../../principles/platform/README.md), One owner per resource;
  [ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision),
  Ownership boundaries).
- **The host's desired state lives in the repository.** The playbook is the
  source of truth, and kore coordinates Ansible rather than reimplementing its
  reconciliation
  ([Platform principles](../../principles/platform/README.md), Each app requests its desired state from its own
  repository, Coordinate upstream tools, never reimplement
  them; ADR 0141).
- **Pinned.** `ansible-core`, `ansible-lint`, the Tailscale package and its apt
  key checksum, and k3s are exact versions
  ([Platform principles](../../principles/platform/README.md), Pin everything; ADR 0141).
- **Look before converging.** `mise run vps-check` shows the diff and changes
  nothing; only `mise run vps-apply` converges
  ([Safety principles](../../principles/safety/README.md), Read-only by default, explicit to
  mutate; ADR 0141).
- **The tailnet is the only way in.** The firewall drops other inbound
  traffic, never flushes the tables Tailscale, Incus and k3s own, and removes
  itself unless the playbook reconnects
  ([ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision)).
- **No address or key in the repository.** The inventory names the host by
  its tailnet name only, and the kubeconfig never enters the repository
  ([ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#consequences);
  [ADR 0142](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#context)).
- **The registry CA's key never leaves the cluster.** The node reads only the
  public `ca.crt` and refuses a value holding a private key
  ([Platform principles](../../principles/platform/README.md), Secrets never touch disk or git in
  plaintext;
  [ADR 0142](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#consequences)).
- **Provider specifics stay in the vps overlay, and it validates before any
  mutation.** The overlay is checked in CI beside `local` and
  `managed-example`
  ([Platform principles](../../principles/platform/README.md), Applications use
  open standards; [AGENTS.md](../../principles/safety/README.md), Validate before
  touching a cluster;
  [ADR 0142](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#consequences)).
- **Every mutation names its context.** Kore reaches the node only through
  the context `kore-vps`, never the current one
  ([Safety principles](../../principles/safety/README.md), Read-only by default, explicit to
  mutate; ADR 0142).
- **Dark until proven.** Every host flag in the vps overlay is off, and turns
  on only through `harness flag activate` after a recorded live-run outcome
  ([Platform principles](../../principles/platform/README.md), A feature activates in stages, each on proof;
  [ADR 0077](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision);
  ADR 0142, Every flag off).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. The
context map gives this domain no code line, so they start from the host
playbook and the files whose headers cite this domain's ADRs.

- `infra/hosts/**`: the vps playbook, its inventory and maintenance window, the
  port table, and every role: `base`, `tailscale`, `sshd`, `network`,
  `neovim`, `incus`, `k3s`, `openbao` and `agents`. The `openbao` role places
  Secrets' seal key, and the Secrets charter leaves it here.
- `infra/tofu/stacks/tailnet/`: the stack's current files, `main.tf` (the
  access policy and the machine tags), `versions.tf`, `README.md` and the
  provider lock `.terraform.lock.hcl`, named file by file (ADR 0141's
  account-level state). A tailnet DNS file added later is Names and
  certificates'. The lock file is named on its own because a `**` glob does
  not match a dotfile. It pins the provider for the whole stack, so a Names
  and certificates change that adds tailnet DNS may update it without this
  domain signing off.
- `infra/environments/vps/environment.yaml`: the vps overlay (ADR 0142). Its
  `values/` and `manifests/` belong to the domains whose releases they
  configure.
- `tools/kore/src/config/`: the k3s pin check (`k3s-pin*`), the kubelet
  settings (`kubelet-settings*`), the node's budget (`node-capacity*`) and the
  capacity verdict (`capacity-fit*`). The CLI's overlay readers and Suborg
  tenancy's `app-sizing*` and `cross-file-rules*` sit in the same code domain,
  so the ownership check reports `config` as a straddle.
- `tools/kore/src/platform/`: the platform's own pod requests
  (`platform-requests*`), the host check-mode preflight (`preflight-host*`)
  and the node capacity status row (`capacity-status*`).
- `docs/operations/resource-budgets.md`: the operator's page on budgets and
  capacity warnings.
- The integration specs for each of these, and
  `tools/*/integration/contracts/host-node/**`, the contract tests this domain
  writes as a requester
  ([ADR 0192](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: `.mise.toml` (the platform owner's);
  `infra/environments/schema.json` (the Kore CLI's validation);
  `config/app-sizing*` and `config/cross-file-rules*` (Suborg tenancy's quota
  rules); the data-path specs `integration/platform/data-path-*` and
  `integration/config/data-path-*` and their `common/values/policy-controller-*`
  files (Platform releases' sizing); `integration/config/vps-cluster-ca.spec.ts`
  and `platform/helm-delivery-ca.spec.ts` (the in-cluster CA, Names and
  certificates'); `integration/config/vps-openbao-seal.spec.ts` (Secrets');
  `integration/config/vps-disk-alert-rules.spec.ts` (Signals and alerts');
  `integration/config/vps-observability-values.spec.ts` (Telemetry's); the
  `golden-path-k3s-restart*` drill (ADR 0153, Platform releases' and Host
  maintenance with no hand's); and `runtime/host-*` (Local environment's
  host leases and locks).

## Capability requests

Host and node files no request yet: every item it holds builds on code it
owns. Requests filed against this domain come from Secrets (the seal key
placement, ADR 0168, built in #1591), Platform releases (the measurement,
#1542, ADR 0152), Data protection and recovery (the interim target, #1668),
Name serving (the port table, #1628), Host maintenance with no hand, Rebuild
the box and Names serve on vps.

Filed while drafting this charter:

- #2594 (`shape:decision`): accept ADRs 0151 and 0152, apart from ADR 0152's
  platform pod line, which #2526 asks Platform releases' owner about, and give
  the one maintenance window its day and hour, so the host's windowed and
  capacity capabilities are decided.

## Open questions

- **Two windows in the data.** The owner settled one maintenance window owned
  by this domain (plan 18, Domain map decisions, closing #1501). The k3s
  window in `infra/hosts/vps/inventory.yaml` is every Sunday at 03:00 UTC,
  `confirmed: true`, as the owner answered on #2594 (#1500). The kernel reboot
  ticket #1539 proposed Sunday 04:00 in the owner's time; the inventory's
  window is the one both the upgrade and the reboot read.
- **Who owns the suborg quota render?** `config/app-sizing*` renders each
  suborg's ResourceQuota and LimitRange from the same sums the budget judges
  (ADR 0152 and ADR 0165). This charter leaves it to Suborg tenancy, which
  owns the quota boundary. The Suborg tenancy lane may hand it back here; the
  two lanes settle it, and it asks no owner decision.
- **Who owns the capacity status row?** `platform/capacity-status*` is the status row
  that warns when the node's requests reach 80 percent of its allocatable.
  It predates ADR 0152 and cites no ADR. This charter claims it as the node's
  capacity; the catalog engine, which owns status, may claim it instead; the
  two lanes settle it, and it asks no owner decision.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[ADR 0141](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)
and
[ADR 0142](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)
(`accepted`), and
[ADR 0151](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md)
and
[ADR 0152](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)
(`proposed`). They move into `decisions/` here with #2433.
