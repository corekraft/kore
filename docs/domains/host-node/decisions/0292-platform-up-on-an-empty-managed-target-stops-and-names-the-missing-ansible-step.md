---
status: proposed
summary: On a managed target that does not answer, kore platform up refuses behind the flag managed-empty-target-check and names the Ansible step that installs the target's VMs and k3s, with Ansible keeping the host, the VMs and their k3s; the flag is declared and absent from the nonprod, prod and vps overlays, so it is off and nothing changes until an owner-approved live run.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0292: Platform up on an empty managed target stops and names the missing Ansible step

Refines [The vps environment targets the persistent k3s node as a managed cluster](0142-the-vps-environment-targets-the-persistent-k3s-node-as-a-managed-cluster.md), which keeps Ansible as the owner of the k3s node, and builds on [The VPS host is converged by an Ansible playbook in the repository](0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md) and [kore-epyc runs prod k3s, non-prod k3s and the agents as Incus VMs on one host](0257-kore-epyc-runs-prod-k3s-non-prod-k3s-and-the-agents-as-incus-vms-on-one-host.md).

## Context

The managed targets are kore-nonprod and kore-prod. Both are Incus VMs on kore-epyc, and both run k3s. Ansible converges the host, the two VMs and their k3s from the repository. kore never creates a managed cluster. [Give each upstream tool one responsibility](../../../decisions/0002-tool-responsibility-boundaries.md) keeps that ownership with Ansible.

For a managed provider, `ensureCluster` in `tools/kore/src/platform/bootstrap.ts` only reads the cluster. It runs `kubectl get namespace kube-system` against the environment's context. If that read fails, the failure reaches the operator as the raw error. The error does not say which Ansible step the operator runs first.

The ticket and the brief that this ADR settles are [Decide how kore platform up takes an empty managed target to a ready platform](https://github.com/corekraft/kore/issues/5683) and its brief. The brief compared three options. This ADR takes the first: Ansible stays the owner, and kore names the missing step.

The pinned k3s version is `v1.37.2+k3s1`. It lives in `infra/hosts/vps/roles/k3s/defaults/main.yaml`, which is the one place it is pinned. The refusal does not repeat it, so the pin cannot drift between two files.

## Decision

1. Ansible owns the host, the two managed VMs and their k3s. kore does not install, upgrade or remove them.
2. A new flag, `managed-empty-target-check`, turns on a check for a managed target. With the flag on, a failed cluster read refuses before anything is created or reconciled. The refusal names the target's context, names the step `ansible-playbook --diff epyc.yaml` in `infra/hosts/vps`, names the rerun `kore platform up --environment <name>`, and keeps the read failure as its cause.
3. The overlays `nonprod`, `prod` and `vps` do not set the flag, so it is off there. An overlay entry set to `false` would add a value to the chart render of every environment, and a checksum with it, so the flag stays out of the overlays. With the flag off, the read and its error are the same as before.
4. The two manual steps stay outside kore, as a stage of rebuilding the box. They are the OS install and the tailnet sign-in, as the host README states. The operator who rebuilds kore-epyc does them. kore does not ask for them, and it does not provide them.
5. A failed read refuses in the same way whether the target is empty or unreachable. kore cannot tell the two apart from the read alone. The refusal shows the read's cause, so the operator can see which one it is.

## Consequences

- An empty managed target gets a named next step instead of a raw read error. The operator runs one Ansible command, then reruns `kore platform up`.
- Nothing changes while the flag is off. The offline render of `nonprod` and `prod` is byte-identical with and without this change. The run with the flag off reads the cluster exactly as before.
- The way back is the flag off, or a `git revert` of the change that adds the check. Neither keeps state.
- The first install on an empty kore-nonprod and an empty kore-prod is a separate step. It is one-way, because kore-prod holds Kore's registry. The owner approves it, as [A first-install change that no flag can hold proves itself on an empty target](../../../decisions/0248-a-first-install-change-that-no-flag-can-hold-proves-itself-on-an-empty-target.md) requires.
- The vps overlay has the same gap, and the flag's scope does not cover it yet. The flag's `applies` list names only `nonprod` and `prod`, because the Ansible step this ADR names installs the kore-nonprod and kore-prod VMs. Whether vps gets a step of its own is an open owner decision, and this ADR does not decide it.
- The host-node charter and glossary name only kore-vps. They do not yet name kore-nonprod, kore-prod or kore-epyc. That update is not part of this ADR.
