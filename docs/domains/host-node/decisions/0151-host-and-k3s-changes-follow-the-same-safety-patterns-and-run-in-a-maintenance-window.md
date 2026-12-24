---
status: accepted
summary: Ansible host changes declare the same safety patterns as cluster changes, k3s upgrades go only through the Ansible version pin one minor at a time inside a maintenance window held as repository data, after a datastore snapshot, restarting k3s in place and never draining, and a validate check fails when the k3s pin and the overlay's kubernetesVersion disagree.
date: 2026-11-20
last-verified: 2026-12-06
---

# ADR 0151: Host and k3s changes follow the same safety patterns and run in a maintenance window

Source: [issue #1479](https://github.com/corekraft/kore/issues/1479), grilled against the owner interview record in [issue #1478](https://github.com/corekraft/kore/issues/1478) (decisions 3 and 8).

Refines: [The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md) and [The vps environment targets the persistent k3s node as a managed cluster](0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md).

## Context

The owner's promise is that a change never takes an app down, while infrastructure events (a kernel reboot, a k3s upgrade) can, and are scheduled and recover without a hand. A single node cannot drain: a PodDisruptionBudget guards evictions, so `kubectl drain` hangs on it. Today the base role installs unattended security upgrades daily and sets no reboot policy, so a new kernel waits for someone to reboot. `k3s_version` (`v1.37.2+k3s1`) and the overlay's `kubernetesVersion` (`1.37.2`) are two copies of one fact, guarded only by a literal in a test.

## Decision

- **Host changes use the cluster's patterns.** A no-behaviour-change host change was proven by a check-mode run from kore-agents showing `changed=0` (`mise run vps-check`, now removed; refined 2026-12-22, below). A behaviour change merges flag-off, reading its flag from the vps overlay as `k3s-registry-trust` does, and activates after a live outcome.
- **k3s upgrades have one path.** Only the Ansible `k3s_version` pin, one minor version at a time, inside the maintenance window, restarting k3s in place and never draining. The role takes a datastore snapshot first. `kubernetesVersion` in the overlay moves in the same pull request, and a validate check fails when the two disagree.
- **A k3s upgrade cannot be flagged,** so it is its own event in the window. Its rollback is restoring the pre-upgrade datastore snapshot and reinstalling the previous pin in the same window.
- **The window is repository data:** a weekday and an hour in UTC in the vps inventory, recurring every week (refined 2026-12-06, 2026-12-22 and 2026-12-23, below). The k3s upgrade tasks refuse to run outside it unless the run names an override the playbook prints.
- **The registry CA is installed by the k3s role, with no by-hand step (owner, 2026-11-20).** Behind `k3s-registry-trust`, the role reads the registry's public `ca.crt` from its Secret with the host kubeconfig, writes it and `/etc/rancher/k3s/registries.yaml`, and restarts k3s only on change. Until `kore platform up` has deployed the registry the task skips and says so, and the next `vps-apply` converges it. Ansible owns it, not OpenTofu ([The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md)). Only the public certificate is read; the key never leaves the cluster. This replaces [The vps environment targets the persistent k3s node as a managed cluster](0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md)'s export of the CA file to the controller.
- **Kernel reboots run from the playbook, inside the window** (refined 2026-12-22, below). `unattended-upgrades` installs security updates and never reboots. An Ansible-run playbook reboots the host only when `/var/run/reboot-required` exists and only inside the window. Before the reboot it stops the delivery tick and the agent panes; after it, it waits until the node and every release are Ready (refined 2026-12-06, below). The host must recover without a hand: k3s, Tailscale and the Incus VMs start on boot, and a boot drill proves it before the first app.

## Consequences

- A kernel reboot is a short scheduled outage of everything on the host, the agents VM included. This is the accepted cost of a single node.
- The k3s pin and the overlay cannot drift apart unnoticed.

## Refinements

- **2026-12-06: the window is weekly, every Sunday at 03:00 UTC.** The owner answered the window's day and hour on [#2594](https://github.com/corekraft/kore/issues/2594) (option B, weekly: "one weekly window, every Sunday at 03:00 UTC, serves both the k3s upgrade and the reboot"). The first-Sunday-of-the-month proposal above is replaced. A monthly window would leave a kernel fix waiting up to four weeks; Debian kernel fixes arrive at no fixed cadence, and the reboot runs only when one is required. The inventory holds `weekday` and `hour_utc` with `confirmed: true`, and no `day_of_month`.

- **2026-12-06: the kernel reboot is an Ansible-run playbook, not `Automatic-Reboot`.** The owner accepted option B on [#2594](https://github.com/corekraft/kore/issues/2594) (2026-11-30), and the proposed `Automatic-Reboot` line above is replaced. `unattended-upgrades` never reboots. The playbook reboots only when `/var/run/reboot-required` exists and only inside the window, and the base role's `reboot-notifier` writes that file. This is the mechanism #1480 settled (point 11) and #1539 plans.

- **2026-12-22: the kore-vps playbook is removed.** kore-vps expired, and the owner ordered its Ansible target removed ([Remove the Ansible target kore-vps, which expired](https://github.com/corekraft/kore/issues/8173)). `infra/hosts/vps/site.yaml` is gone, with its `vps-lint`, `vps-check` and `vps-apply` tasks and the `kore-agents` entry. The check-mode proof named above was made before that removal. Which play converges the other roles is open, on [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175).

- **2026-12-22: no playbook runs the kernel reboot or holds the window.** `infra/hosts/vps/reboot.yaml` is removed, and the `kore-vps` entry of the inventory is removed with it, so no inventory names the window. No playbook runs the kernel reboot or a windowed k3s upgrade until [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175) decides. `infra/hosts/vps/epyc.yaml` still applies the k3s role to kore-prod and kore-nonprod with `k3s_upgrade_window: false`, so a pin change there runs with no window. The `kernel-reboot-in-window` flag stays declared, off, and the `--window` path of `harness panes` stays until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes it.

- **2026-12-23: the window's home is the VM play of `infra/hosts/vps/epyc.yaml`, for kore-prod and kore-nonprod.** This refines the window bullet above: the vps inventory entry that held the window was removed on 2026-12-22, so the window moved to the one play that still applies to kore-prod and kore-nonprod. The play holds `k3s_maintenance_window` with `weekday: sunday`, `hour_utc: 3` and `confirmed: true`. The day and hour are the owner's answer in [the owner's decision on the maintenance window](https://github.com/corekraft/kore/issues/2594), which the 2026-12-06 refinement records as `confirmed: true`. The play keeps `k3s_upgrade_window: false`, so no run reads the window. The statement of 2026-12-22 that no inventory holds the window still holds. This replaces the 2026-12-22 statement that no playbook holds the window; the statement that no playbook runs the kernel reboot or a windowed upgrade still holds. The kernel reboot and the other roles wait on [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175).
- **2026-12-23: the stop on building the reboot playbook is lifted, for building only.** The 2026-12-22 statement above holds until [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175) decides. Its advisor decision keeps the `agent-panes` role for the reboot playbook. The [reboot path decision](https://github.com/corekraft/kore/issues/8272#issuecomment-7943714547) chose a playbook behind `kernel-reboot-in-window`, off. The owner's correction of 2026-12-23 on [Add the kernel reboot playbook with its window](https://github.com/corekraft/kore/issues/1539) says to build it. The `agent-panes` role is applied on kore-epyc after `epyc-vms`, where incus runs, with the VM its wrapper drives as the parameter `agent_panes_host: kore-agent-runner`. No playbook runs a reboot or a windowed k3s upgrade. The reboot action comes in a later pull request, behind the flag, off.

## Open owner decisions

None. The owner answered the one open question on [#2594](https://github.com/corekraft/kore/issues/2594) (2026-11-30, option B). Its cost is stated there: up to one short outage a week, only in a week with a kernel update. That outage covers the Incus VMs that share the host, and the owner accepted it.
