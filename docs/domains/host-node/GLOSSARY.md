---
status: active
summary: The terms Host and node uses in its own sense, from the host playbook, the check-mode run, the kore_host table and the firewall rollback timer to the node, the agents VM, the host flag and the k3s pin, and, on proposed ADRs, the maintenance window, the kubelet reserves, the eviction floor, the capacity budget, the committed share, the rehearsal k3s, the port table and the host addresses; shared terms link to the context map.
last-verified: 2026-11-29
---

# Host and node glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the flag terms (environment flag, feature flag, flag manifest,
proof run), the delivery loop's safety pattern and outcome, and the app
model's suborg. **Window** is listed under the context map's
[Terms with two meanings](../terms-with-two-meanings.md): here it
is the **Maintenance window**, never Evidence and activation's activation
window.

The **Interim target** and the **Off-host target** of a backup are Data
protection and recovery's ([its glossary](../data-protection/GLOSSARY.md)).
**Platform pod sizing** is Platform releases'
([its glossary](../platform-releases/GLOSSARY.md)). The **Static seal key** the
`openbao` host role places is Secrets' ([its glossary](../secrets/GLOSSARY.md)).
Terms marked _proposed_ rest on an ADR that is still `proposed` (#2594).

**Host**:
The rented server `kore-vps`: four cores, 64 GiB and two disks in software
RAID1. It runs the **Node** and the **Agents VM**. Ansible owns everything on
it; its address is never in the repository ([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)).
_Avoid_: Server, box (the box is Rebuild the box's whole machine and its data)

**Host playbook**:
`infra/hosts/vps/site.yaml` and its roles were the source of truth for the
**Host** and the **Agents VM**. The file is removed, and no playbook applies to it now ([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)).
_Avoid_: Provisioning script, bootstrap

**Check-mode run**:
`mise run vps-check` was the **Host playbook** run with `--check --diff`, which
showed what a converge would change and changed nothing. The task is removed. A clean one reported
`changed=0` ([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)).
_Avoid_: Dry run (kore's own term for a render), plan

**Host firewall**:
The nftables table `kore_host` the `network` role owns. It drops inbound
traffic except the tailnet and what the tailnet needs, never flushes the
ruleset, and leaves forwarding to Tailscale, Incus and k3s ([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)).
_Avoid_: Security group, iptables rules

**Firewall rollback timer**:
The timer a newly applied **Host firewall** arms. It removes the firewall
unless the playbook reconnects and disarms it, so a bad rule cannot lock the
owner out ([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)).
_Avoid_: Dead man's switch

**Node**:
The one k3s node on the **Host**, installed and owned by the `k3s` role and
reached only over the tailnet through the context `kore-vps`. Kore deploys
to it and never creates it ([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md), [The vps environment targets the persistent k3s node as a managed cluster](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)).
_Avoid_: Cluster (the cluster is what runs on it), server

**Agents VM**:
`kore-agents`, the Incus VM on the **Host** where agent panes run, capped at
40 GiB. The **Host playbook** converges it through the host ([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)).
_Avoid_: Dev box, workstation

**Host flag**:
A flag in the vps overlay that a host role reads before it changes anything,
such as `k3s-registry-trust`. Off, the role changes nothing; it turns on only
through `harness flag activate` after a recorded live run ([The vps environment targets the persistent k3s node as a managed cluster](decisions/0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)).
_Avoid_: Ansible variable, role toggle

**k3s pin**:
`k3s_version` in the `k3s` role's defaults: the exact k3s release the
**Node** runs. The vps overlay's `kubernetesVersion` states the same fact
([The VPS host is converged by an Ansible playbook in the repository](decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md); the agreement check is [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md), _proposed_).
_Avoid_: k3s channel, k3s tag

**Maintenance window** _(proposed, [Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md))_:
The shared [Maintenance window](../context-map.md#change-safety), defined in
the context map. This domain's copy differs: it placed the window in the kore-vps
inventory entry as repository data, which was removed on 2026-12-22. The window is held
now in the VM play of `epyc.yaml` for kore-prod and kore-nonprod. It runs a k3s upgrade
inside the window as well as the kernel reboot the shared term names. The status is proposed; the shared
definition is the accepted one.
_Avoid_: Downtime, outage window, activation window (Evidence and activation's)

**Datastore snapshot** _(proposed)_:
The copy of the **Node**'s SQLite datastore the `k3s` role takes before an
upgrade. Restoring it and reinstalling the previous **k3s pin**, in the same
window, is the upgrade's rollback ([Host and k3s changes follow the same safety patterns and run in a maintenance window](decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md)).
_Avoid_: Backup (Data protection and recovery's), etcd snapshot

**Kubelet reserves** _(proposed)_:
The `kube-reserved` and `system-reserved` amounts the kubelet keeps back
from pods for the node's own processes, measured on kore-vps and written
from the overlay into the k3s config ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
_Avoid_: Overhead, headroom

**Eviction floor** _(proposed)_:
The `memory.available` threshold, set above the kubelet's 100Mi default, at
which the kubelet evicts pods before the kernel's OOM killer acts; with the
disk thresholds it is one `eviction-hard` argument ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
_Avoid_: OOM threshold, memory limit

**Allocatable** _(proposed)_:
What the **Node** offers pods: the overlay's CPU and memory less the
**Kubelet reserves** and the **Eviction floor**, plus a disk figure for the
k3s volume ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
_Avoid_: Capacity, node size

**Capacity budget** _(proposed, [One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md))_:
The shared [Capacity budget](../context-map.md#change-safety), defined in the
context map. This domain's copy differs: it reads the budget as **Allocatable**
less the platform's own pod requests, taken from the rendered platform
releases, never declared as a number, and unjudged while a platform pod has no
request. The status is proposed; the shared definition is the accepted one.
_Avoid_: Quota (a quota is one suborg's share), limit

**Committed share** _(proposed)_:
The fraction of the **Capacity budget** the suborg quotas together may
commit, at worst-case surge: 0.8 by default, set in the overlay, so a rollout
keeps headroom ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
_Avoid_: Overcommit ratio, quota fraction

**OOM priority** _(proposed)_:
The Incus `limits.memory.oom_priority` on the **Agents VM**, which makes the
kernel take the VM before a pod when memory runs out ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md)).
_Avoid_: OOM score, swappiness

**Rehearsal k3s** _(proposed)_:
A second k3s from the same role and **k3s pin**, in an Incus VM on the
**Host**, built only while rehearsing and removed after, sized by shrinking
the **Agents VM** ([vps v1 is every applicable flag proven live, one per run, from release locks](../../decisions/0147-vps-v1-is-every-applicable-flag-proven-live-one-per-run-from-release-locks.md)).
_Avoid_: Staging cluster, test cluster

**Port table** _(proposed)_:
`infra/hosts/vps/port-table.yaml`, the one list of what the **Host**
publishes: each public or tailnet port, the node port it maps to and the
Service that owns it ([vps has an internal Gateway on the tailnet and an external Gateway on public 443](../name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md), Name serving's).
_Avoid_: Port map, firewall rules

**Host addresses** _(proposed)_:
The **Host**'s public and tailnet addresses, read from its facts and
published to the cluster as the `kore-host-addresses` ConfigMap, with the task
output suppressed. They never appear in the repository ([vps has an internal Gateway on the tailnet and an external Gateway on public 443](../name-serving/decisions/0160-vps-has-an-internal-gateway-on-the-tailnet-and-an-external-gateway-on-public-443.md)).
_Avoid_: Public IP, node IP
