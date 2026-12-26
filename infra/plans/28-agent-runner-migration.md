---
status: active
summary: The move of kore-agent-runner into the tainted agent sandbox node of kore-nonprod. This plan sets the steps of Stage 1, the spike, with its check and its way back. Stages 2 to 6 each need their own decision item first. The plan becomes active when its pull request merges.
last-verified: 2026-12-20
---

# Agent Runner Migration Plan

## Purpose

This plan answers the parts that owner-main asked for in [docs(host-node): the migration plan that owner-main approves before any ticket changes kore-agent-runner](https://github.com/corekraft/kore/issues/7331). The spec sets the six stages.

- Spec: [spec(agent-runtime): run each agent session in a throwaway agent sandbox, in six stages](https://github.com/corekraft/kore/issues/7318)
- Map: [map(agent-runtime): the tickets of the six stages of the agent runtime](https://github.com/corekraft/kore/issues/7328)

This plan is the gate of the spec. It is not a seventh stage. No ticket changes kore-agent-runner until owner-main approves the plan. The spike is a ticket, so the gate covers the spike too.

The plan sets the steps of Stage 1 only. Owner-main decided this on 2026-12-20. Each of Stages 2 to 6 needs its own decision item first.

The plan adds no code and changes no host. Its facts come from a read-only report of 2026-12-20, from 04:21Z to 04:23Z. Each number from that report is a snapshot, and the number says so.

### Approval and status

- Owner-main approves this plan with a comment on its pull request. The comment names the head of the pull request. owner-main 2026-12-20.
- The status of this plan is draft until the pull request merges. On merge, the status becomes active. owner-main 2026-12-20.

## 1. Current State of kore-agent-runner

### The virtual machine

- kore-agent-runner is an Incus virtual machine on kore-epyc. Its limit is 32 vCPU and 60 GiB. It sits on the bridge incusbr-agents, at address 10.82.0.10.
- Dated note, 2026-12-23: the role gives 32 vCPU. The record [the kore-epyc VMs take 24 GiB for prod, 32 GiB for nonprod and 32 vCPU for the agent runner](../../docs/domains/host-node/decisions/0372-the-kore-epyc-vms-take-24-gib-for-prod-32-gib-for-nonprod-and-32-vcpu-for-the-agent-runner.md) sets it. The value of 24 vCPU from 2026-12-20 no longer applies. Its SSH port answers on the tailnet only. Source: `infra/hosts/vps/roles/epyc-vms/defaults/main.yaml`.
- In this plan, "the host" means the virtual machine kore-agent-runner. A change on kore-epyc, such as the firewall table, is a separate host change. Its own step names it. owner-main 2026-12-20.

### Kubeconfig on the runner

- The file `~/.kube/config` exists on the runner. Owner-main checked it and read no credential in it.
- The file names one cluster, at `https://127.0.0.1:46739`. The file has the date 2026-12-17.
- That cluster is a local test cluster on the runner. It is not kore-nonprod and it is not kore-prod.
- Owner-main confirmed that the no-production-cluster rule of the spec holds. No agent holds a kubeconfig of kore-nonprod or kore-prod. owner-main 2026-12-20.
- The standalone k3s of the spike writes its own kubeconfig as root under `/etc/rancher/k3s`. That kubeconfig stays root-only. The agent user does not get a copy. The uninstall removes the file. owner-main 2026-12-20.
- Owner-main approved a second file for the spike session: a namespace-only token file at `/home/agent/.kube/spike.yaml`. The owner is agent and the mode is 0600. owner-main 2026-12-20.
- The token in that file lasts 24 hours. Nothing renews it. The flag `agent_runner_spike_access` creates the file. The file goes when that flag is off, and at uninstall. owner-main 2026-12-20.
- The record of the exception is on main. Its file is [The spike token file of kore-agent-runner is a recorded exception to secrets living only in the store, ending with the spike](https://github.com/corekraft/kore/blob/main/docs/domains/secrets/decisions/0324-the-spike-token-file-of-kore-agent-runner-is-a-recorded-exception-to-secrets-living-only-in-the-store-ending-with-the-spike.md). Its line in `AGENTS.md` is on main too. The exception ends with the spike. Nobody turns on the flag `agent_runner_spike_access` except with `-e`, in a host step that owner-main names. owner-main 2026-12-20.
- If the spike runs longer than 24 hours, owner-relay runs the access step again as a host step that owner-main names. The step makes a new token and rewrites `/home/agent/.kube/spike.yaml`. Nothing renews the token by itself. owner-main 2026-12-20.
- The spike check runs at step 2 of the spike. See [Stage 1: Spike](#stage-1-spike).

### k3s membership

- The runner is not a member of any k3s cluster. At the snapshot, the host has no k3s binary, no k3s unit and no `/etc/rancher` folder.
- The k3s role does not run on the runner. The README says that the k3s virtual machines of kore-epyc are not built yet.
- The host has a k3d cluster named kore-local. The cluster does not run. It is a local cluster and is not a member of kore-nonprod.

### Taints

- No taint exists in code and none exists on the host.
- The accepted decision [kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](../../docs/domains/host-node/decisions/0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md) does not yet apply to the host.

### Kubelet reservation

- No kubelet reservation for the runner exists in code.
- The join decision item sets the reservation from measured use. See [What a Failed Join Does](#4-what-a-failed-join-does) and the join decision item.

### Ansible role

- The play "Converge the agent runner VM" in `infra/hosts/vps/epyc.yaml` runs these roles: base, sshd, hc, agents, agents-housekeeping and epyc-guest-keys.
- The README of `infra/hosts/vps` runs the play with `ansible-playbook --diff epyc.yaml`. No mise task runs it. Plain `ansible-playbook` is the accepted route. A mise task is an optional later ticket. owner-main 2026-12-20.
- The firewall of the runner is not in the virtual machine. It is the table `inet kore_epyc` on kore-epyc, in `infra/hosts/vps/roles/epyc-network/templates/nftables.conf.j2`. The virtual machine runs no nftables.
- The join rule allows TCP 10250 and UDP 8472 from kore-nonprod. It exists only as a render, in `infra/hosts/vps/test/agent-join-access.nft.j2`. It is not live.

### What runs on the runner

- The runner has 21 lane state files in `~/lanes`. Snapshot, 04:22Z.
- The runner has 26 live hc terminals and 7 hidden finished terminals. Snapshot, 04:22Z.
- The runner has 163 worktrees under `.claude/worktrees`. Snapshot, 04:23Z.

## 2. Where the Lanes Run During the Move

The lanes run on kore-agent-runner, outside agent sandboxes, until their own move is proven. The ticket states this rule.

A lane keeps its worktree and its checkout on the runner until Stage 6.

No stage stops a running lane. Owner-main 2026-12-20 gave the meaning: no lane loses work. A moved lane cuts over at a quiet point. Its host sessions end their turn and stop. Its lead starts again in an agent sandbox. See [Stage 4: One Lane Moves](#stage-4-one-lane-moves).

The lane green-main-lead runs on kore-agents, not on kore-agent-runner. The lane lists in `~/lanes/SPLIT.md` show it.

The lane set is the ten lane leads of [GitHub App per Lane Plan](27-github-app-per-lane.md) on kore-agent-runner. Owner-main 2026-12-20. See [The Lane of Stage 4, the Order of Stage 5 and the Memory of Each Lane](#9-the-lane-of-stage-4-the-order-of-stage-5-and-the-memory-of-each-lane).

## 3. The Six Stages

Each stage has a check and a way back. The way back is the rollback line of the ticket.

Stage 1 has its steps in this plan. Stages 2 to 6 each need their own decision item first. The decision item of each stage sets its steps. owner-main 2026-12-20.

### Stage 1: Spike

A stronger session runs the spike. The spike is research with a live risk to the lanes. The spike ticket is [spike(agent-runtime): answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335). Owner-main names it as the spike ticket. owner-main 2026-12-20.

The ticket [feat(agent-runtime): start the apps/agent-runtime Kotlin service dark behind the flag agent-runtime.sandbox-api](https://github.com/corekraft/kore/issues/7336) starts the Kotlin service. It is Stage 2 work and is not part of the spike. owner-main 2026-12-20.

The spike has these steps, in this order.

1. Before the spike, Ansible from git creates the snapshot folder `/var/lib/kore/canary-snapshot` on the virtual machine. The folder is root-owned, with mode 0700. Run this step in check mode first, as [Every host step](#every-host-step) sets. owner-main 2026-12-20.
2. The spike session runs the spike check: no kubeconfig on the runner names a nonprod or prod server. The spike session posts only server lines on the ticket of this plan. It never posts a credential. owner-main 2026-12-20.
3. Owner-main gives the start with a `Start:` comment on the spike ticket. See [The Spike Start](#10-the-spike-start).
4. Confirm that the lanes are quiet. See [Quiet](#quiet).
5. Tell owner-relay for kore-agent-runner that the spike starts.
6. Save the output of `nft list ruleset` and `iptables-save` to a file in `/var/lib/kore/canary-snapshot`. The variable `CANARY_SNAPSHOT_DIR` points at that folder. owner-main 2026-12-20.
7. Check that Docker and k3s use the same iptables backend before the install.
8. Run the canary in check mode once on the host, before the install. It must pass.
9. Run the install in check mode with `--diff`, and post its diff on the ticket of this plan. Then run the install from git through Ansible. The install uses `--disable traefik,servicelb`. The cluster and service CIDRs must overlap neither the Docker bridges nor the VM network.
10. Run the canary again after the install. The canary first checks that its uninstall script exists and can run. If the script is missing, the canary fails before anything else. If a check fails, the canary runs the uninstall and restores the saved rules.
11. Answer the seven questions with numbers. Write the answers in one decision record. owner-main 2026-12-20.
12. Post the measured time of the install and of the canary on the ticket of this plan. owner-main 2026-12-20.
13. At the end of the spike, owner-relay runs the play without the flag `agent_runner_spike_access`. Ansible deletes the token file `/home/agent/.kube/spike.yaml` and the cluster objects of the spike. This happens before owner-main closes the spike ticket. owner-main 2026-12-20.

The decision record refines [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../docs/decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).

The canary checks these items in check mode. It tests github.com and api.anthropic.com, with 10 seconds for each. It runs `hc ls`. It checks that the lane terminal named in `CANARY_LANE_TERMINAL` appears in the list.

The spike session runs the canary. Nothing else runs it. owner-main 2026-12-20.

The canary uninstall for the spike is `k3s-uninstall.sh`. The spike installs a standalone server, and this script is the current default of the canary. No ticket changes that default. owner-main 2026-12-20.

**Check:** the spike session removes standalone k3s. The canary passes. The live rules equal the saved rules. The canary mode `rules-equal` gives that check.

**Way back:** the canary uninstall and the saved rules.

### Stage 2: Dark Build and Node Join

This plan does not set the steps of Stage 2. The join decision item sets them. owner-main 2026-12-20.

Owner-main sets these points for Stage 2, in advance of its decision item.

- The join rule sits behind its own flag in the epyc-network role. The rule is not live until its flag is on. owner-main 2026-12-20.
- A failed join runs the canary uninstall. Owner-relay runs the kore-epyc play with that flag off. owner-main 2026-12-20.
- The join is a separate step. That step sets `CANARY_K3S_UNINSTALL` to `k3s-agent-uninstall.sh`, the uninstall script that the k3s installer writes for an agent node. owner-main 2026-12-20.
- The reservation has no number in this plan. The join decision item sets it from the measured peak use of the lanes over 24 hours. It compares that peak with the measured total of the virtual machine as available memory. This plan uses no figure from earlier drafts before that measurement. owner-main 2026-12-20.

**Way back to Stage 1, from the ticket:** the flag turns off. The uninstall of the agent node removes the node. The firewall change only adds a rule, so the rule comes out. The lanes never stop.

### Stage 3: Slice Proof

Stage 3 needs its own decision item first. The decision item sets its steps.

**Check, from the spec:** one writer session runs in an agent sandbox that the API started. The agent sandbox shows in the owner's Herdr with no manual step. The writer opens a pull request through its grants. The transcript is in SeaweedFS, and the OpenTelemetry data is in the telemetry stack, before the agent sandbox ends. The ledger keeps a pointer to the archive.

The agent sandbox leaves Herdr when it ends. The agent sandbox holds no token.

**Way back, from the ticket:** the flag turns off. A running agent sandbox archives and ends. The lanes stay on the host.

At the end of Stage 3, owner-main names the lane of Stage 4 and the order of Stage 5. owner-main 2026-12-20.

### Stage 4: One Lane Moves

Stage 4 needs its own decision item first. The default candidate for the lane of Stage 4 is agent-runtime-lead. Owner-main names the lane at the end of Stage 3. owner-main 2026-12-20.

**Check, from the spec:** the lane delivers a pull request from agent sandboxes only. No other lane notices the move.

**Way back, from the ticket:** the lane starts its sessions on the host again. Its worktree and its checkout stay on the host until Stage 6. The reservation goes up again by the same amount.

### Stage 5: All Lanes Move

Stage 5 needs its own decision item first. Owner-main names the order of the moves at the end of Stage 3. owner-main 2026-12-20.

**Check, from the spec:** no lane runs on the host outside an agent sandbox.

**Way back, from the ticket:** one lane at a time returns to the host. The reservation goes up by the memory of that lane. The agent runtime keeps the lanes that stay.

### Stage 6: The Host Is Clean

Stage 6 needs its own decision item first. Owner-main 2026-12-20 set the cleanup rule for it. A step removes only what it names. Before each removal, the step bundles the unpushed work of that worktree. The details go in the Stage 6 item.

**Check, from the spec:** the runner holds no worktree, no checkout and no bare agent tooling. The runner has no kubelet reservation.

**Way back, from the ticket:** Ansible from git rebuilds the host tooling. Each lane returns to the host from git. The data of each session is in the archive.

## 4. What a Failed Join Does

The ticket states the rule. The join stops itself, and the lanes keep running. The Stage 2 decision item names the mechanism that stops the join. Owner-main 2026-12-20 answered these points under [Stage 2: Dark Build and Node Join](#stage-2-dark-build-and-node-join).

- The join rule sits behind its own flag. A failed join runs the canary uninstall. Owner-relay runs the kore-epyc play with that flag off.

**Check after a failed join:** the node is absent from kore-nonprod. The rule is absent from the firewall of kore-epyc. The lane terminals are still listed. The canary check passes.

## 5. What Stops the Agent Lanes, and for How Long

### Quiet

Owner-main accepted this definition on 2026-12-20. The lanes are quiet when all of these are true:

- No writer, judge or researcher session runs on the runner.
- Every lead sits at an idle prompt.

Owner-relay confirms quiet with `hc ls` on the runner. Owner-relay posts the result on the ticket of this plan before each host step.

### The stop time

The stop time is the time that the lanes are quiet for each host step. The plan does not guess it. Owner-main 2026-12-20 set the measurement.

- Owner-relay runs the check mode of each host step and times it.
- The spike session posts the measured time of the install and of the canary after the spike.
- Each number goes on the ticket of this plan.

No number is in this plan until a measurement posts it.

### Other stops

- The spec says that no stage stops a running lane. Owner-main 2026-12-20 gave the meaning: no lane loses work.
- The firewall rollback timer on kore-epyc is 300 seconds. It is a firewall timer, not a lane stop.
- The canary checks of github.com and api.anthropic.com time out after 10 seconds each. These timeouts are not lane stops.
- An agent sandbox ends after 2 hours idle or 24 hours alive. That rule ends agent sandboxes. It does not stop lanes.

## 6. Data and Worktrees That Must Survive Each Step

Each row names one item that must survive. "Keep" means the item stays unchanged. The last column gives the later stages, which their own decision items set.

| Item | Where it is | Stage 1 | Later stages |
| --- | --- | --- | --- |
| Lane worktrees (163 at the snapshot) | `.claude/worktrees` on the runner | Keep | Set by each stage's decision item |
| Lane checkouts | Under each lane's worktree | Keep | Set by each stage's decision item |
| Main checkout | `/home/agent/development/corekraft/kore` | Keep | Keep. Ansible does not restore it |
| Ledger | `.kore/state/ledger.jsonl` in the main checkout | Keep | Keep in the main checkout on the runner until the Stage 2 decision item moves it. Owner-main 2026-12-20 |
| Identity file | `~/.config/kore/identities.sops.json` | Keep | Keep. Ansible does not restore it |
| Age key | `~/.config/sops/age/keys.txt` | Keep | Keep. Ansible does not restore it. [decision(secrets): record the age key on kore-agent-runner as an exception, or move the identity store into the secrets store](https://github.com/corekraft/kore/issues/7802) tracks the runner key |
| Lane state files | `~/lanes` | Keep | Keep. Ansible does not restore it |
| hc state folder | Named by `hc server status` on the runner | Keep. No step of this plan touches it | Read the folder from `hc server status` and name it in the decision item of each stage |
| Saved rules of the spike | `/var/lib/kore/canary-snapshot` | Write before the install | Keep until the spike ends |
| The gh and claude sign-ins | Each user account on the runner | Keep | Entered by hand. Ansible does not restore them |

Nothing on the disk of an agent sandbox outlives it. The data of an agent sandbox lives in the archive. The ticket and the spec give that rule.

## 7. Who Runs Each Step

Owner-relay runs each Ansible run, from git. Nobody changes the host by hand. Owner-main 2026-12-20.

### Every host step

Every host step runs in this order:

1. Owner-relay runs the Ansible run in check mode with `--diff`, from git.
2. Owner-relay posts the diff on the ticket of this plan.
3. Owner-relay runs the real run, from git.

No host step runs before the check mode posts its diff. Each stage step that changes the host repeats this order.

### Who runs each step

- **Owner-relay** runs each Ansible run on kore-agent-runner and on kore-epyc, from git. Owner-relay runs the check mode before the real run. Owner-relay confirms quiet before each host step.
- **Owner-main** gives the spike start. Owner-main approves this plan on its pull request. Owner-main answers each decision item. Owner-main names the lane of Stage 4 and the order of Stage 5 at the end of Stage 3.
- **The spike session** runs the spike ticket. It runs the canary. It posts the server lines of the spike check and the measured times.
- **Writer sessions** run the tickets of each later stage. Each ticket is small enough for one writer session.

## 8. The Three Readings

Owner-main confirmed each reading on 2026-12-20. The readings are part of the spec's gate.

1. **The gate covers the spike.** The spec reads the gate rule to cover the spike. So this plan comes before the spike start. owner-main 2026-12-20: confirmed.
2. **The spike may write a kubeconfig.** The spec reads the no-token-to-production rule to allow the kubeconfig that standalone k3s writes for the throwaway spike cluster. Owner-main checked `~/.kube/config`. It names only the local test cluster at `https://127.0.0.1:46739`, and it has the date 2026-12-17. The rule is not broken. owner-main 2026-12-20: confirmed.
3. **The spike ends with standalone k3s removed.** A later join cannot share the host with a standalone server. owner-main 2026-12-20: confirmed.

## 9. The Lane of Stage 4, the Order of Stage 5, and the Memory of Each Lane

Owner-main names the lane of Stage 4 and the order of Stage 5 at the end of Stage 3. The default candidate for Stage 4 is agent-runtime-lead. owner-main 2026-12-20.

The lane set is the ten lane leads of [GitHub App per Lane Plan](27-github-app-per-lane.md) on kore-agent-runner. The other state files belong to retired or finished sessions. The groups named grants-pool-libs and grants-7819 are writers of access-grants-lead. owner-main 2026-12-20.

The memory below is a snapshot. It is the sum of the resident memory of the Claude processes in each working directory, at 2026-12-20 04:21:57Z. Resident memory counts shared pages, so each sum is an upper bound.

| Working-directory group | Memory, GiB (snapshot) | A lead of the ten lanes, or a writer of one |
| --- | --- | --- |
| agent-runtime-lead | 1.14 | Yes, lead |
| prod-path-lead | 0.88 | Yes, lead |
| main checkout | 0.84 | No. It is the main checkout |
| feature-flags-lead | 0.63 | Yes, lead |
| undercurrent-lead | 0.57 | Yes, lead |
| data-lead | 0.56 | Yes, lead |
| attachment-lead | 0.51 | Yes, lead |
| products-lead | 0.47 | Yes, lead |
| names-lead | 0.47 | Yes, lead |
| ci-queue-stats | 0.39 | No |
| lanes-lead | 0.38 | Yes, lead |
| yaml-readers | 0.37 | No |
| spawn-budget-read | 0.37 | No |
| uc-release-6776 | 0.36 | No |
| restore-check-append-only | 0.36 | No |
| grants-pool-libs | 0.36 | Yes, writer of access-grants-lead |
| grants-7819 | 0.34 | Yes, writer of access-grants-lead |
| lanes-build-files | 0.33 | No |
| cap-sandbox-image | 0.31 | No |
| services-block | 0.30 | No |

Three more groups exist at the snapshot. Node wrapper processes use 3.36 GiB across 42 processes. They may belong to lanes. Two Java processes use 1.66 GiB, and nobody has identified them. Four herdr-core processes use 0.07 GiB.

Snapshot totals at 04:21:45Z: the host has 58.84 GiB in total. It uses 23.59 GiB, has 5.99 GiB free and has 35.24 GiB available. It has no swap.

This plan gives no kubelet reservation number. The join decision item sets the reservation from measured peak use. See [Stage 2: Dark Build and Node Join](#stage-2-dark-build-and-node-join). owner-main 2026-12-20.

## 10. The Spike Start

The spike starts only when all of these are true.

1. Owner-main gives the start with a `Start:` comment on the spike ticket.
2. The lanes are quiet, as [Quiet](#quiet) defines it. Owner-relay posts that result on the ticket of this plan.
3. The spike session tells owner-relay for kore-agent-runner before the start.
4. The snapshot folder exists, and the spike session has saved the output of `nft list ruleset` and `iptables-save` to it.
5. The canary passes once on the host before the install.
6. The spike session has posted the spike check of step 2 on the ticket of this plan.

Owner-main 2026-12-20 confirmed the spike ticket as [spike(agent-runtime): answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335). The ticket [feat(agent-runtime): start the apps/agent-runtime Kotlin service dark behind the flag agent-runtime.sandbox-api](https://github.com/corekraft/kore/issues/7336) is Stage 2 work and does not start the spike. owner-main 2026-12-20.

## 11. What Stays Open

Owner-main answered each open point and each conflict on 2026-12-20. Each answer below has its date. The end of this part lists the points that remain open.

### Answers

- **The approval route.** Owner-main approves this plan with a comment on its pull request. The comment names the head of the pull request. On merge, the status becomes active. owner-main 2026-12-20.
- **The spike kubeconfig.** Owner-main confirmed the reading in [The Three Readings](#8-the-three-readings). The file names only the local test cluster. owner-main 2026-12-20.
- **The spike ends with standalone k3s removed.** Owner-main confirmed it. owner-main 2026-12-20.
- **Host or virtual machine.** "The host" means the virtual machine kore-agent-runner. owner-main 2026-12-20.
- **The uninstall script of the spike.** The spike uses `k3s-uninstall.sh`, the current default of the canary. owner-main 2026-12-20.
- **The uninstall script of the join.** The join sets `CANARY_K3S_UNINSTALL` to `k3s-agent-uninstall.sh` in its own step. No ticket changes the canary default. owner-main 2026-12-20.
- **The uninstall check.** Right after each install, the canary checks that its uninstall script exists and can run. If the script is missing, the canary fails before anything else. owner-main 2026-12-20.
- **The snapshot folder.** `/var/lib/kore/canary-snapshot` on the virtual machine. It is root-owned, with mode 0700. Ansible from git creates it in the step before the spike. `CANARY_SNAPSHOT_DIR` points there. owner-main 2026-12-20.
- **The spike ticket.** The spike ticket is [spike(agent-runtime): answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335). The ticket [feat(agent-runtime): start the apps/agent-runtime Kotlin service dark behind the flag agent-runtime.sandbox-api](https://github.com/corekraft/kore/issues/7336) is Stage 2 work. owner-main 2026-12-20.
- **The spike runs the canary.** Owner-main 2026-12-20.
- **Quiet.** Owner-main accepts the definition in [Quiet](#quiet). Owner-relay confirms quiet with `hc ls` before each host step. owner-main 2026-12-20.
- **The stop time.** Owner-relay runs the check mode of each host step and times it. The spike session posts the measured time of the install and of the canary. The numbers go on the ticket of this plan. owner-main 2026-12-20.
- **The Ansible runs.** Owner-relay runs `epyc.yaml` from git, in check mode with `--diff` first. It posts the diff on the ticket of this plan. Then it runs the real run. Plain `ansible-playbook` is the accepted route. owner-main 2026-12-20.
- **The firewall play.** Owner-relay runs the kore-epyc play with `ansible-playbook`. A mise task is an optional later ticket. owner-main 2026-12-20.
- **The spike check.** Owner-relay has no part in it. The spike session runs the check of step 2 and posts server lines only, never credentials. owner-main 2026-12-20.
- **The failed join.** The join rule sits behind its own flag in the epyc-network role. A failed join runs the canary uninstall. Owner-relay runs the kore-epyc play with that flag off. The join decision item shows both renders. owner-main 2026-12-20.
- **The reservation.** This plan gives no number. The join decision item sets it. It uses the measured peak use of the lanes over 24 hours. It compares that peak with the measured total of the virtual machine, as available memory. owner-main 2026-12-20.
- **The host sessions of the moved lane.** The moved lane cuts over at a quiet point. Its host sessions end their turn and stop. Its lead starts again in a sandbox. Stage 4 names it. owner-main 2026-12-20.
- **Stage 6 and the worktrees.** Stage 6 follows the cleanup rule. A step removes only what it names. Before each removal, the step bundles the unpushed work of the worktree. owner-main 2026-12-20.
- **The ledger.** The ledger stays in the main checkout on the runner until the Stage 2 decision item moves it. owner-main 2026-12-20.
- **The lane set.** The ten lane leads of [GitHub App per Lane Plan](27-github-app-per-lane.md) on kore-agent-runner. owner-main 2026-12-20.
- **The access-grants lane.** Its writers are the groups grants-pool-libs and grants-7819. owner-main 2026-12-20.
- **The hc state folder.** Read it from `hc server status` and name it in [Data and Worktrees That Must Survive Each Step](#6-data-and-worktrees-that-must-survive-each-step). No step of this plan touches it. owner-main 2026-12-20.
- **The lane of Stage 4 and the order of Stage 5.** Named at the end of Stage 3. The default candidate for Stage 4 is agent-runtime-lead. owner-main 2026-12-20.

### Points still open

- **The stop time.** No measured number exists yet. The measurement in [The stop time](#the-stop-time) sets it.
- **The reservation.** No number exists yet. The join decision item sets it.
- **The mechanism of a failed join.** The Stage 2 decision item names the mechanism.
