---
status: accepted
summary: A pull timer on kore-vps runs platform up from main, and a held commit waits for a hand rollout.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0247: A timer on kore-vps rolls out the platform from main

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § kore on kore-vps, following main](../../../../infra/plans/23-undercurrent-on-corekraft.md#kore-on-kore-vps-following-main)

## Context

### What the code shows

- Today no merge changes the platform on kore-vps by itself. Only `platform up` applies it.
- This includes the part of Argo CD. `platform up` builds the values of the configuration releases from its checkout. It pins the app records to the checkout `HEAD`.

## Decision

**Pick.** A second pull timer on kore-vps runs `kore platform up --environment vps` from main. It is not the host updater.

**Reversible: yes.** The two new flags start off. With a flag off, the host role removes what it installed. The hand rollout stays. A bad run can leave a change that a revert does not undo, such as a CRD upgrade.

This is the design. The flags `platform-rollout-shadow` and `platform-rollout-apply` start off.

### How it arrives

- The timer applies the head of main, with the chart lock and the image lock of the newest release.
- It runs all of `platform up`, so it delivers each phase and the app records.
- It runs as the user `kore-rollout`, not root. It reads the public repository with no token.
- It installs the packages of that commit from the lockfile, with no install scripts.
- A commit that changes only inert paths starts no run. A test pins the inert paths.
- The timer and the host updater share one lock, so they never apply at the same time.
- This lock does not cover a hand rollout. See "A hand rollout and the timer".
- The host playbook will write its applied commit to `/etc/kore-host-update/applied`. `platform up --on-host` will read this file.

### What it holds

A held commit holds the whole range. The run then applies nothing, records the reason and sends an alert.

1. A commit that the App of the judge did not merge into main.
2. A commit without successful `check`, `scan` and `release-gate` runs on that commit.
3. A commit that changes a check workflow and a cluster input together.
4. A commit that changes the version pins in `infra/catalog/versions.yaml`.
5. A change in `infra/hosts/` that the host does not have yet. This replaces the host check over SSH.
6. An image signer in the image lock that the vps image policy does not admit.
7. A chart from the lock that differs between the release tag and the commit.

The next release clears hold 7 with no hand step. A merged pull request that adds the signer clears hold 6. The other holds need a hand rollout by a session.

### How it stops

- Open an issue in corekraft/kore with the label `vps-rollout-stop`. The label `vps-host-update-stop` stops this timer too.
- The timer reads the switch before each run and again immediately before `platform up`. A failed read also stops it.
- The switch does not end a run that is active.

### A hand rollout and the timer

When the apply flag is on, a session does these steps for each hand rollout:

1. Open an issue in corekraft/kore with the label `vps-rollout-stop`.
2. Wait until no run of the timer is active. Read the state of the timer service on kore-vps over SSH. If this read fails, do not start.
3. Run the hand rollout from a commit of main that is not older than the last applied commit. Use the chart lock and the image lock of the newest release.
4. After a green hand rollout, record the applied commit with the command for this. Also record the `platform.rolled-out` event.
5. Close the issue that the session opened. Do not close a switch issue that a different person or session opened.

If the hand rollout fails, keep the issue open until a hand rollout of a fix or a revert is green.

Each other hand command that changes the vps cluster, such as the uninstall of a release, uses steps 1, 2 and 5.

This is a rule for the session. No code refuses a hand command that does not obey it.

### How it fails and rolls back

- A run stops at the first red readiness check. Helm returns the failed release to its last good state, as the code does now.
- The timer records the commit, sends an alert and does not try that commit again.
- Roll back by a revert that the judge merges. The next run applies it. For a chart from the lock, the revert waits for the next release.
- The timer never removes a release. A revert of a flag-on that added a release fails the run until a session uninstalls it. A new ticket decides this.
- The 5 minute recovery limit of the plan is **not proven** for this path. The live proof records the real time.

### What this changes

This record changes [Platform releases reach vps by a recorded rollout and roll back by revert](https://github.com/corekraft/kore/blob/main/docs/domains/platform-releases/decisions/0150-platform-releases-reach-vps-by-a-recorded-rollout-and-roll-back-by-revert.md). The changes start when the apply flag is on. Until then, each old rule stays.

It replaces these rules:

- "never scheduled in v1" and "nothing rolls out automatically". A timer now starts the run. Reason: a merge must reach the cluster with no hand step.
- The rollout from kore-agents at a tag. The timer runs on kore-vps and applies main. A hand rollout also uses a commit of main. Reason: a held commit can be newer than each tag, and a tag cannot hold a signer that a later pull request adds.
- The rollout of a revert from the previous tag. The next run applies the revert from main. Reason: the timer applies the head of main, so it replaces a rollout of an older tag.
- The one rerun for a temporary cause, for the timer only. The timer does not try that commit again. Reason: no person is there to judge the cause. A session can still rerun a hand rollout one time.
- The `platform.rolled-out` event as the only record of a rollout. Reason: the timer cannot write to the ledger. For each green run, the timer records the commit, the release tag and the two lock digests in its record file on kore-vps. The last good rollout is the newer of these two: the last green run in this file, and the last `platform.rolled-out` event.

It keeps these rules:

- A pull request that the judge merges admits each new signer.
- vps can stay behind. A held commit keeps vps behind.
- A failed rollout stops at the first red readiness check. No person does a partial repair by hand.
- A rollback is a revert. No person or timer uses `helm rollback`.
- A flag that is off is not a rollback by itself.
- A pin upgrade runs in local first. The timer holds it, so a session does the hand rollout.

`harness platform rollout-drift` reads only the `platform.rolled-out` event. After a timer run, its result is not correct. A new ticket makes the drift check also read the record of the timer. The apply flag stays off until that ticket is complete.

This decision turns no flag on and permits no host change.

## Consequences

### Limit of trust

The timer has cluster admin, and cluster admin is root on this one node. So merge rights become root. The apply flag stays off until [Stop an agent on kore-agents from reading the key of the judge](https://github.com/corekraft/kore/issues/4020) is complete.

### Why not the other options

- **Argo CD takes the core releases:** [Platform configuration reaches the cluster through Argo CD](https://github.com/corekraft/kore/blob/main/docs/domains/portal/decisions/0043-platform-configuration-through-argo-cd.md) keeps the trust chain and its order in `kore`. Argo CD also does not run the other steps of `platform up`.
- **A timer on kore-agents:** it opens a path from the VM of the agents to cluster admin on production.
- **A job in the cluster:** a bad change can break the job that must undo it.
- **A GitHub runner:** [the host update ruling](https://github.com/corekraft/kore/issues/3965#issuecomment-7531090199) already refused it.
- **Release tags only:** each flag change and each revert then waits for a release. A tag also cannot hold the signer that a later pull request adds.
- **One lock for the hand rollout too:** the lock of `kore` is a file on one machine, and the hand rollout runs on kore-agents.

## Dated note, 2026-12-11: the timer removes a release under five conditions

The line "The timer never removes a release" no longer holds. The timer removes a release only when the five conditions of [The rollout timer on kore-vps removes a release only when five conditions hold](0254-the-rollout-timer-on-kore-vps-removes-a-release-only-when-five-conditions-hold.md) are all true. A session removes each release that stays.

## Refinements

- **2027-01-01: the rollout hold reads `release.yaml` `release-gate`.** The `release.yaml` `integration` job is removed, and `release-gate` replaces it ([ci(release): the release gate reads integration-kore, integration-harness and check of the push run](https://github.com/corekraft/kore/issues/9786)). Hold 2 needs `check.yml` `check`, `check.yml` `scan` and `release.yaml` `release-gate`. A commit between the applied commit and this change has the old job name `integration` and no `release-gate`. The rule holds that range. The timer cannot run now, because the apply flag is off. See [A release waits for the push runs of its own commit, not for a second run of the integration tests](0493-a-release-waits-for-the-push-runs-of-its-own-commit-not-for-a-second-run-of-the-integration-tests.md).
