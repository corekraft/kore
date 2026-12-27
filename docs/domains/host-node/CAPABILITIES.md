---
status: active
summary: The capabilities Host and node offers, each with its status written by harness capability status from its evidence; the host playbook, tailnet-only access, the one k3s node, the agents VM, the vps overlay and the node's registry trust are decided, the windowed and capacity capabilities are decided by "Host and k3s changes follow the same safety patterns and run in a maintenance window" and "One-node capacity is a declared budget that quotas enforce, and memory favours the cluster", accepted on #2594, and the rehearsal, port and backup-target capabilities wait on their neighbours' ADRs.
last-verified: 2026-12-06
capabilities:
  [
    {
      id: vps-host-playbook,
      title: "The Ansible playbook in the repository that converged the vps host is removed; no playbook applies to kore-vps",
      status: decided,
      flag: none,
      flag-reason: "A host playbook, not a cluster change: “The VPS host is converged by an Ansible playbook in the repository” decided the host layer with no flag, and it changed the host only when the owner ran its vps-apply task, which is removed; each later host behaviour change reads its own flag from the vps overlay",
      products: [host-node, host-maintenance, rebuild-the-box],
      items: [],
      decided-by: [141],
      environments: {},
    },
    {
      id: tailnet-only-host-access,
      title: "The host firewall drops inbound traffic except the tailnet, never flushes other tables, and removes itself unless the playbook reconnects",
      status: decided,
      flag: none,
      flag-reason: "Part of the host layer “The VPS host is converged by an Ansible playbook in the repository” decided with no flag; a newly applied firewall guards itself with a rollback timer instead",
      products: [host-node, names-on-vps, rebuild-the-box],
      items: [],
      decided-by: [141],
      environments: {},
    },
    {
      id: single-node-k3s,
      title: "The k3s role installs one pinned k3s node with its API on the tailnet only and writes the kore-vps context",
      status: decided,
      flag: none,
      flag-reason: "The node every flag runs on cannot sit behind one: “The VPS host is converged by an Ansible playbook in the repository” and “The vps environment targets the persistent k3s node as a managed cluster” decided it with no flag",
      products:
        [host-node, host-maintenance, platform-releases, rebuild-the-box],
      items: [],
      decided-by: [141, 142],
      environments: {},
    },
    {
      id: agents-vm,
      title: "The kore-agents VM on the host is capped at 40 GiB, and the playbook converges the tools agent panes run",
      status: decided,
      flag: none,
      flag-reason: "Host tooling for agent panes, outside the cluster: “The VPS host is converged by an Ansible playbook in the repository” decided the host layer, Incus among it, with no flag",
      products: [host-node, factory],
      items: [],
      decided-by: [141],
      environments: {},
    },
    {
      id: vps-managed-overlay,
      title: "The vps overlay targets the Ansible-installed node as a managed cluster through the kore-vps context, with every flag off",
      status: decided,
      flag: none,
      flag-reason: "The overlay turns nothing on by itself: “The vps environment targets the persistent k3s node as a managed cluster” lists every feature flag in it as false, and each turns on only through its own activation",
      products: [host-node, platform-releases, names-on-vps, ship-an-app],
      items: [],
      decided-by: [142],
      environments: {},
    },
    {
      id: node-registry-ca-trust,
      title: "The k3s role installs the in-cluster registry's public CA on the node from its Secret, with no by-hand export",
      status: live,
      flag: k3s-registry-trust,
      products: [host-node, images, ship-an-app],
      items: [],
      decided-by: [142],
      environments: {},
    },
    {
      id: host-check-mode-preflight,
      title: "The vps preflight of kore platform up refuses a vps run without --on-host with no network check; its host check-mode run is removed because the host kore-vps expired",
      status: decided,
      flag: none,
      flag-reason: "The refusal reads no flag. The decision that set the host check is “Host and k3s changes follow the same safety patterns and run in a maintenance window”",
      products: [host-node, platform-releases],
      items: [],
      decided-by: [151],
      environments: {},
    },
    {
      id: k3s-version-agreement,
      title: "kore validate fails when the k3s role's k3s_version and the vps overlay's kubernetesVersion disagree",
      status: decided,
      flag: none,
      flag-reason: "A validation before any mutation, so it needs no flag (“Host and k3s changes follow the same safety patterns and run in a maintenance window”)",
      products: [host-node, platform-releases],
      items: [],
      decided-by: [151],
      environments: {},
    },
    {
      id: k3s-upgrade-window,
      title: "A k3s upgrade runs only inside the maintenance window, one minor version at a time, after a datastore snapshot, restarting k3s in place and never draining, unless the run names the override it prints; the window is held in the VM play of epyc.yaml for kore-prod and kore-nonprod, marked confirmed as the owner answered, since the kore-vps entry was removed on 2026-12-22",
      status: decided,
      flag: k3s-upgrade-window,
      products: [host-node, host-maintenance],
      items: [1500],
      decided-by: [151],
      environments: {},
    },
    {
      id: kernel-reboot-in-window,
      title: "unattended-upgrades keeps installing and never reboots; no playbook runs a reboot now, since the reboot playbook was removed with the kore-vps target on 2026-12-22",
      status: decided,
      flag: kernel-reboot-in-window,
      products: [host-node, host-maintenance],
      items: [1539],
      decided-by: [151],
      environments: {},
    },
    {
      id: kubelet-reserves,
      title: "The k3s config carries kube-reserved, system-reserved, one eviction-hard memory floor, image garbage collection thresholds and graceful node shutdown, all from the overlay's cluster.kubelet",
      status: decided,
      flag: k3s-kubelet-reserves,
      products: [host-node, host-maintenance, platform-releases],
      items: [1537, 1542],
      decided-by: [152],
      environments: {},
    },
    {
      id: agents-vm-oom-priority,
      title: "The agents VM carries an Incus limits.memory.oom_priority, so the kernel takes it before a pod, and a read-only check prints the cgroup of a pod and of the k3s unit",
      status: decided,
      flag: agents-vm-oom-priority,
      products: [host-node, factory],
      items: [1538],
      decided-by: [152],
      environments: {},
    },
    {
      id: node-capacity-budget,
      title: "The budget is the overlay's allocatable less the kubelet's reserves and the platform's pod requests; the suborg quotas together may commit 80 percent of it, and the verdict refuses to judge while a platform pod has no request",
      status: decided,
      flag: none,
      flag-reason: "A validation before any mutation, so it needs no flag (“One-node capacity is a declared budget that quotas enforce, and memory favours the cluster”)",
      products: [host-node, suborgs, platform-releases],
      items: [1542],
      decided-by: [152],
      environments: {},
    },
    {
      id: agent-sandbox-node,
      title: "Removed by refactor(host-node): remove the unused Kata agent sandbox node role: the node role for the join of kore-agent-runner to kore-nonprod with a taint, a kubelet reservation and default-deny networking. The join never ran, and the owner dropped it on 2026-12-27. No code on main makes this node.",
      status: decided,
      flag: none,
      flag-reason: "Removed by refactor(host-node): remove the unused Kata agent sandbox node role, which deleted the role, its entry and its specs. The role had two switches, agent_sandbox_node_join and agent_sandbox_node_remove, and both defaulted to false, so it needed no flag.",
      products: [host-node, agent-runtime],
      items: [],
      decided-by: [317, 433],
      environments: {},
    },
    {
      id: agent-runner-canary,
      title: "The canary of the spike that checks the lanes before and after the k3s install. It uninstalls k3s and restores the saved rules when a check fails.",
      status: decided,
      flag: none,
      flag-reason: "The canary only checks the lanes and rolls back a change. The harness refuses a flag name that holds an underscore, so the switch is the Ansible variable agent_runner_spike_snapshot, which defaults to false and so runs no task. The next ticket adds agent_runner_spike_k3s, which does not exist yet.",
      products: [host-node, agent-runtime],
      items: [],
      decided-by: [317, 433],
      environments: {},
    },
    {
      id: agent-runner-cleanup,
      title: "The removal of the worktrees, the checkouts and the bare agent tooling after the last lane moves.",
      status: decided,
      flag: none,
      flag-reason: "The cleanup runs once, after the last lane moves, and carries no switch of its own, so it needs no flag.",
      products: [host-node, agent-runtime],
      items: [],
      decided-by: [317, 433],
      environments: {},
    },
  ]
---

# Host and node capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The sixteen below are decided by accepted ADRs: six host-layer capabilities
by [The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md) and [The vps environment targets the persistent k3s node as a managed cluster](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md), and seven windowed and capacity capabilities by [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md)
and 0152, accepted on #2594, and three capabilities of the agent sandbox node by [kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](decisions/0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md). The change [refactor(host-node): remove the unused Kata agent sandbox node role](https://github.com/corekraft/kore/pull/8452) removed the first of them, agent-sandbox-node, so its entry in the front matter of this file says that it is removed. [kore-agent-runner stays separate from kore-nonprod, and agent-runtime leases its agent sandboxes from it](decisions/0433-kore-agent-runner-stays-separate-from-kore-nonprod-and-agent-runtime-leases-its-agent-sandboxes-from-it.md) replaces that record and drops the join. The canary describes the spike, which stays. The cleanup describes the removal after the last lane moves. The three still waiting rest on neighbours'
proposed ADRs and are listed under
[Not yet a capability](#not-yet-a-capability).

## vps-host-playbook

`infra/hosts/vps/site.yaml` converged `kore-vps` and the agents VM until it was
removed. No playbook applies to `kore-vps` now. `ansible-core` and `ansible-lint` are exact versions in
`.mise.toml`, and the roles use only `ansible.builtin` modules, so no
collection needs a pin. The provider's OS install and the Tailscale sign-in
approval stay manual.

- **Decided by**
  [The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision)
  (accepted).
- **Flag:** none. It is the host layer, and it changes the host only when the
  owner ran `vps-apply`, which is removed.
- **Products:** Host and node itself; Host maintenance with no hand, whose
  playbooks run through it; Rebuild the box, which reconverges a new host
  from it (`infra/hosts/vps/README.md`, Rebuilding from nothing).
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## tailnet-only-host-access

The `network` role owns one nftables table, `kore_host`. It drops inbound
traffic except loopback, replies, the tailnet, Tailscale's WireGuard port,
ICMP and DHCP replies. It never flushes the ruleset, so the tables Tailscale,
Incus and k3s own survive a reload, and it leaves forwarding to them. A newly
applied firewall arms a timer that removes it unless the playbook reconnects
and disarms it. The playbook refuses to close public SSH until the host is
signed in to the tailnet. The tailnet's access policy and machine tags are
OpenTofu's, in `infra/tofu/stacks/tailnet`.

- **Decided by**
  [The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision)
  (accepted).
- **Flag:** none. The rollback timer guards each new firewall instead.
- **Products:** Host and node itself; Names serve on vps, whose internal path
  is reached only over the tailnet; Rebuild the box, whose first apply closes
  public SSH.
- **Items:** none open. Publishing the Gateways' node ports adds to this table
  behind `host-published-ports` (#1628), listed below.
- **Environments:** none activated; it has no flag.

## single-node-k3s

The `k3s` role installs k3s at the pinned `k3s_version` on one node, with the
SQLite datastore, Traefik and servicelb disabled, secrets encryption on, its
data on its own volume at `/var/lib/rancher`, and CPU and IO weight over the
agents VM. The API's certificate names only the host's tailnet name and
address, and the firewall drops its port publicly. The `k3s` role wrote the
controller's kubeconfig to `~/.kube/kore-vps.yaml` with the context
`kore-vps`; it never enters the repository.

- **Decided by**
  [The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision)
  ("Later roles (Incus, k3s) join it") and
  [The vps environment targets the persistent k3s node as a managed cluster](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#context)
  (the cluster's facts), both accepted.
- **Flag:** none. It is the node every flag runs on.
- **Products:** Host and node itself; Host maintenance with no hand, which
  restarts it in place; Platform releases, whose releases it runs; Rebuild
  the box, which reinstalls it.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## agents-vm

The removed `incus` role initialised Incus from a preseed and ran `kore-agents`, a VM
on the private bridge `incusbr0`, capped at 40 GiB of memory and started on
boot. The playbook's second play reached it through the host and converged
it, until the playbook was removed: the `agents` role installed herdr-core, bd, Claude Code, gh, mise and tmux
for the `agent` account, a local mkcert CA trusted in the system store, a
`kore-dns` link for `platform.kore.internal` names, and the lane tooling
(#2180). Its sign-ins (`gh auth login`, `claude`) stay manual and are never
backed up.

- **Decided by**
  [The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md#decision)
  (accepted): Ansible owns the host's layer, Incus among it.
- **Flag:** none. It sits outside the cluster.
- **Products:** Host and node itself; Factory delivery loop, whose panes run
  in it.
- **Items:** none open. Its OOM priority (#1538) is listed below.
- **Environments:** none activated; it has no flag.

## vps-managed-overlay

`infra/environments/vps/environment.yaml` has provider `managed`, cluster
profile and driver `external`, containerd and Kubernetes `1.37.2`, and the
context `kore-vps`. It declares `cpus` 4, `memoryMB` 20480 and `diskSize`
`300g` as the share kore may plan for, the domain `kore.internal`, an
in-cluster registry on the pinned ClusterIP `10.43.0.50:5000`, and the
release mirror. Every feature flag is listed and `false`. `mise run validate`
checks it in CI beside `local` and `managed-example`.

- **Decided by**
  [The vps environment targets the persistent k3s node as a managed cluster](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#decision)
  (accepted), which refines
  [Keep provider specifics in environment overlays](../../decisions/0012-environment-overlays-hold-provider-specifics.md).
- **Flag:** none. The overlay turns nothing on by itself.
- **Products:** Host and node itself; Platform releases, which rolls releases
  out to it; Names serve on vps and Ship an app from push to flag-on, whose
  vps runs read it.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## node-registry-ca-trust

The node's containerd trusts the in-cluster registry's CA, so k3s pulls from
it over TLS. With `k3s-registry-trust` on, the `k3s` role reads only the
`ca.crt` key of the TLS Secret `kore-registry/oci-registry-tls` through the
controller's kubeconfig, and refuses a value that holds a private key. It
writes the CA to `/etc/rancher/k3s/registry-ca.crt` and a `registries.yaml`
entry for the overlay's `registry.address`, and restarts k3s only when one of
them changed. While the Secret is absent the task skips and says the registry
is not deployed yet. With the flag off it changes nothing.

- **Decided by**
  [The vps environment targets the persistent k3s node as a managed cluster](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md#consequences)
  (accepted). The owner's answer of 2026-11-20 on #1479, which removed the
  by-hand export, is recorded in [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md) (`accepted`); [The vps environment targets the persistent k3s node as a managed cluster](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)'s
  Consequences already state it.
- **Flag:** `k3s-registry-trust`, an environment flag for vps and
  managed-example, never retired.
- **Products:** Host and node itself; Images, whose registry and CA it
  trusts; Ship an app from push to flag-on, whose images the node pulls.
- **Items:** none open. #1505 built it, and #2111 named a missing controller
  kubeconfig.
- **Environments:** none activated.

## host-check-mode-preflight

The vps preflight of `kore platform up` no longer runs the host playbook in
check mode. That check is removed, because its host `kore-vps` expired. Without
`--on-host`, a vps run is refused with no network check.

- **Decided by**
  [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md#decision)
  (accepted). [vps v1 is every applicable flag proven live, one per run, from release locks](../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md), which also names it, is still proposed.
- **Flag:** none.
- **Products:** Host and node itself; Platform releases, whose
  `kore platform up` runs it.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## k3s-version-agreement

`kore validate` fails when the k3s role's `k3s_version` and the vps overlay's
`kubernetesVersion` disagree (`k3s-pin.ts`).

- **Decided by**
  [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md#decision)
  (accepted).
- **Flag:** none. It is a validation before any mutation.
- **Products:** Host and node itself; Platform releases.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## k3s-upgrade-window

A k3s upgrade runs only inside the maintenance window, one minor version at a
time, after a datastore snapshot, restarting k3s in place and never draining,
unless the run names the override it prints. The window was every Sunday at
03:00 UTC, confirmed on [#2594](https://github.com/corekraft/kore/issues/2594). It
was held in the kore-vps inventory entry, which was removed on 2026-12-22. It is
held now in the VM play of `epyc.yaml` for kore-prod and kore-nonprod, marked
`confirmed: true`.

- **Decided by**
  [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md#decision)
  (accepted).
- **Flag:** `k3s-upgrade-window`, off in the vps overlay.
- **Products:** Host and node itself; Host maintenance with no hand.
- **Items:** #1500 (built by PR #2136; no kore-vps check-mode run is owed since the kore-vps host was removed on 2026-12-22).
- **Environments:** none activated.

## kernel-reboot-in-window

`unattended-upgrades` keeps installing and never reboots. No playbook runs a
reboot now: `reboot.yaml` was removed with the kore-vps target on 2026-12-22.
The `kernel-reboot-in-window` flag stays declared and off until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes `--window`. The [reboot path decision](https://github.com/corekraft/kore/issues/8272#issuecomment-7943714547) chose a kore-epyc playbook behind `kernel-reboot-in-window`, off, and it is not built yet.

- **Decided by**
  [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md#decision)
  (accepted).
- **Flag:** `kernel-reboot-in-window`, off in the vps overlay.
- **Products:** Host and node itself; Host maintenance with no hand.
- **Items:** #1539 (Host maintenance with no hand's integration ticket, which
  #2303 splits). The playbook is #2700, built by PR #3218; it was removed with
  kore-vps on 2026-12-22, so no run on kore-vps is owed.
- **Environments:** none activated.

## kubelet-reserves

The k3s config carries `kube-reserved`, `system-reserved`, one `eviction-hard`
with a memory floor above the kubelet's 100Mi default, image garbage collection
thresholds and graceful node shutdown, all from the overlay's
`cluster.kubelet`. A missing figure stops the run before it writes the config.

- **Decided by**
  [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md#decision)
  (accepted).
- **Flag:** `k3s-kubelet-reserves`, off in the vps overlay.
- **Products:** Host and node itself; Host maintenance with no hand; Platform
  releases.
- **Items:** #1537 (built by PR #2124); #1542 (the measurement on kore-vps).
- **Environments:** none activated.

## agents-vm-oom-priority

The agents VM carries an Incus `limits.memory.oom_priority`, so the kernel
takes it before a pod, and a read-only check prints the cgroup of a pod and of
the k3s unit.

- **Decided by**
  [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md#decision)
  (accepted).
- **Flag:** `agents-vm-oom-priority`, a new host flag that the vps overlay does
  not declare yet; #1538 adds it.
- **Products:** Host and node itself; Factory delivery loop, whose panes run in
  the agents VM.
- **Items:** #1538.
- **Environments:** none activated.

## node-capacity-budget

The budget is the overlay's allocatable, less the kubelet's reserves and the
platform's own pod requests read from the rendered releases. The suborg quotas
together may commit 80 percent of it, and the verdict refuses to judge while a
platform pod has no request (`node-capacity.ts`, `capacity-fit.ts`,
`platform-requests.ts`).

- **Decided by**
  [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md#decision)
  (accepted).
- **Flag:** none. It is a validation before any mutation.
- **Products:** Host and node itself; Suborgs; Platform releases.
- **Items:** #1542 (the measurement that fills the reserves).
- **Environments:** none activated; it has no flag.

## Not yet a capability

These rest on ADRs that are `proposed`. A capability enters the list above
only once an accepted ADR or a closed `shape:decision` item decides it. [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md) and [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)
were accepted on #2594 on 2026-11-30, so the seven capabilities
they decide are listed above. The three below wait on their neighbours' ADRs.
Once each is decided, it is added with its `decided-by`, and the status command
writes its rung.

- **`rehearsal-k3s`**: the same k3s role and pin in an Incus VM on the host,
  built only while rehearsing and removed after, sized by shrinking the
  agents VM, with its own kube context. [vps v1 is every applicable flag proven live, one per run, from release locks](../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md) (`proposed`) and [The box is rebuilt from git, GHCR and backups under a recovery hold](../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)
  (`proposed`). Built and removed by a consented, named operation, so no flag
  yet. Products: host-node, rebuild-the-box, evidence-activation. Items:
  #1506.
- **`host-published-ports`**: one port table publishes each Gateway and the
  platform DNS per address; a forward-path rule drops every node port that
  arrives off the tailnet, except the external Gateway's; the host writes its
  addresses to the `kore-host-addresses` ConfigMap from its facts, never into
  the repository; and `kore validate` refuses an overlay that disagrees with
  the table. [vps has an internal Gateway on the tailnet and an external Gateway on public 443](../name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md) (`proposed`, Name serving's). Flag
  `host-published-ports`. Products: host-node, name-serving, names-on-vps.
  Items: #1628 (built by PR #1939; the kore-vps apply is owed), #1632.
- **`interim-backup-target`**: a pinned SeaweedFS in its own Incus container
  on the host, with its own thin-pool volume, outside k3s, labelled interim
  and same-RAID1, with the bucket and the three credentials' policies, and a
  report on whether object lock works. [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) (`proposed`, Data protection
  and recovery's). A dark-launched host role. Products: host-node,
  data-protection, rebuild-the-box. Items: #1668.
