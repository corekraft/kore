---
status: accepted
summary: A pull timer on kore-vps applies the host layer of main, and a commit that the accept rule holds waits for a hand apply.
date: 2026-12-09
last-verified: 2026-12-10
---

# ADR 0245: A timer on kore-vps applies the host layer and holds what the accept rule refuses

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § kore on kore-vps, following main](../../../../infra/plans/23-undercurrent-on-corekraft.md#kore-on-kore-vps-following-main)

The sources are [the host update ruling](https://github.com/corekraft/kore/issues/3965#issuecomment-7531090199), [the accept rule ruling](https://github.com/corekraft/kore/issues/3965#issuecomment-7536695778) and [the folder decision](https://github.com/corekraft/kore/issues/4055#issuecomment-7569079190). Where the first two differ, the second applies.

## Context

- kore-vps must apply main by itself, in place, from git (owner, 2026-12-08).
- Until it does, only the main session on the Mac can reach kore-vps.
- Ansible applies each host change with no manual change on SSH. Each change traces to a commit.

## Decision

**The parts**

- A pull timer on kore-vps applies the host layer. Ansible installs the timer.
- The rollout timer delivers the cluster part, when its apply flag is on. See [A timer on kore-vps rolls out the platform from main](../../platform-releases/decisions/0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md).
- Until that flag is on, the recorded rollout stays. See [Platform releases reach vps by a recorded rollout and roll back by revert](../../platform-releases/decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md).
- The timer never runs `kore platform up`.
- It follows main, not release tags.
- It reads the public repository with no token, so it holds no new credential.
- It does not use check mode as a safety step, and it publishes no diff.
- We do not use a self-hosted runner. A runner puts a registration credential on the host and runs workflow code from a public repository there.
- No step destroys or rebuilds the cluster.

**The order**

- Step 0: Kore comes up on kore-vps by the current order, with Ansible from the Mac.
- Step 1: write the accept rule as tested code, with a read-only report over main. It installs nothing on kore-vps.
- Step 2: after Kore is up, Argo CD on kore-vps gets its own live proof. Then it follows main of undercurrent.
- Step 3, the shadow: a timer with no root access, behind a new flag that is off. This step never blocks step 2.
- The shadow runs no file from the fetched tree. It reads main and the stop switch, and records what it would do.
- With the flag off, the role removes the unit.
- Step 4, the root apply: it is behind its own flag, which is off. It turns on only after the next three items.
  - A recorded shadow outcome.
  - A live proof of the stop switch and of the failure alert.
  - Proof that a process in an agent pane on kore-agents cannot read the key of the judge.
- Step 5: a wider apply, one role group at a time, each by a later decision.
- In step 5, k3s waits for `k3s-upgrade-window` on in vps. The firewall, sshd and Tailscale wait for a rollback check from another tailnet machine.

**The accept rule**

- The rule judges each commit of main since the applied commit, by each path that it changes.
- Apply paths are only `files/` and `templates/` of the `base` and `neovim` roles.
- Inert paths are only `docs/`, but not `docs/decisions/` or `docs/domains/`. The code on main removes those two folders, as the accept rule ruling permits.
- Each other path holds the commit, for each author and each check result.
- A symlink, a submodule or a commit with two parents also holds it.
- A commit with an apply path also needs a merge into main by the App of the judge.
- It also needs three successful runs: `check.yml` `check`, `check.yml` `scan` and `release.yaml` `release-gate`.
- Each run must come from the GitHub Actions app, for a push to main, on that commit.
- A missing run holds. A run with one of these names that did not succeed holds, from each source.
- A test pins the three pairs, and a caller cannot replace them with `--check`.

**The installed copy**

- A hand apply installs the updater, its lists, its check pairs and the name of the judge.
- The host runs only that copy. The shadow and the root apply run no updater code from the fetched tree.
- The run uses a pinned Ansible that the bootstrap installed. It installs nothing from the checkout.

**The root apply**

- It runs only the roles on an allowlist that a test pins.
- No k3s, incus, network, sshd, tailscale, openbao or agents VM role is on the list.
- It reads no controller secret.

**A held commit**

- One held commit holds the whole range, so one applied commit always describes the host.
- A revert, a later green commit, a label or a comment does not release it. Only a hand apply releases it.
- For a hand apply, the main session reads the held paths. Then it runs `mise run vps-apply` from a pushed commit of main.
- That commit is the held commit or a later one. Restarts stay in the [maintenance window](https://github.com/corekraft/kore/blob/main/docs/domains/host-node/decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md).
- The hand apply records the applied commit on the host and installs the updater again.
- With no record, or with broken history, the run holds.
- A hold for a pending check or a failed read clears on a later run.
- `vps-apply` records no commit today. This record is necessary before the root apply turns on.

**Failure and alert**

- Recovery goes forward with a new commit. A revert is not a restore, because it does not remove what Ansible installed.
- A removal needs its own task.
- A failed run can leave a partial apply. The run stops and records the commit and the task.
- It sends an alert and does not try that commit again. A held run also sends an alert.
- A person can read the record on the tailnet with no SSH.
- The record names the commit, the tasks and the result, with no diff and no secret.

**The stop switch**

- To stop the updater, open an issue in corekraft/kore with the label `vps-host-update-stop`.
- A browser or a phone is sufficient. No merge and no SSH are necessary.
- The updater reads the switch before each run and again immediately before an apply.
- An open issue with the label stops the run. A failed read also stops it. Close the issue to continue.
- The switch does not end an apply that runs, and it does not undo a hostile run as root.
- The last step is power off in the provider panel. That also stops the cluster and the agents VM.
- This is the design. The shadow run on main reads the label. No timer starts it yet.
- The shadow tickets build it:
  - [Write the shadow run of the host updater, with mocked host and GitHub](https://github.com/corekraft/kore/issues/4213).
  - [Install the shadow timer of the host updater on kore-vps, flag off](https://github.com/corekraft/kore/issues/4214).
  - [Record the shadow run of the host updater on kore-vps and turn its flag on](https://github.com/corekraft/kore/issues/4018).
- The root apply ticket builds it too: [Apply the host layer of kore-vps from the timer, with an allowlist, flag off](https://github.com/corekraft/kore/issues/4019).

## Consequences

- Merge rights become root on the host, and the accept rule alone cannot stop this. The third item of step 4 is the answer.
- A judge that merges a hostile change stays a risk after that.
- A template is Jinja and can run a command as root, so we still trust the judge for that.
- A change of a GitHub setting, such as the ruleset or an App permission, is not a commit. The rule does not see it.
- Over 200 commits of main, the rule held 189. 11 changed only `docs/`, and none was an apply commit.
- So the root apply does almost nothing by itself. A merge to main does not yet update the host with no hand step.
- We do not move the updater, we add no host check, and we keep the accept rule. A move does not change which paths a commit changes.
- Cluster changes are not the work of the timer.

## Open items

- A host apply with no hand step is not decided. If the lead needs it, a new decision is necessary after the shadow record.

## Refinements

- **2026-12-22: the kore-vps playbook is removed.** kore-vps expired, and the owner ordered its Ansible target removed ([Remove the Ansible target kore-vps, which expired](https://github.com/corekraft/kore/issues/8173)). The hand apply that this record names, `mise run vps-apply`, is removed with `infra/hosts/vps/site.yaml`. Which play applies the host layer is open, on [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175).
- **2026-12-30: the host accept rule reads `release.yaml` `release-gate`.** The `release.yaml` `integration` job is removed, and `release-gate` replaces it ([ci(release): the release gate reads integration-kore, integration-harness and check of the push run](https://github.com/corekraft/kore/issues/9786)). The accept rule needs three successful runs: `check.yml` `check`, `check.yml` `scan` and `release.yaml` `release-gate`. A commit between the applied commit and this change has the old job name `integration` and no `release-gate`. The rule holds that range. The hold stops nothing today, because no host update can run now. No person or session gets past it without a changed rule. owner-main accepted this fact. See [A release waits for the push runs of its own commit, not for a second run of the integration tests](../../platform-releases/decisions/0493-a-release-waits-for-the-push-runs-of-its-own-commit-not-for-a-second-run-of-the-integration-tests.md).
