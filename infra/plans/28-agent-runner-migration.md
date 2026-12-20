---
status: draft
summary: The move of kore-agent-runner into the tainted agent sandbox node of kore-nonprod, in six stages. Each stage has a check and a way back. Documents only: no ticket runs and no host changes. owner-main approves this plan before any ticket changes kore-agent-runner.
last-verified: 2026-12-20
---

# Agent Runner Migration Plan

## Purpose

This plan answers the eleven parts that owner-main wants for [docs(host-node): the migration plan that owner-main approves before any ticket changes kore-agent-runner](https://github.com/corekraft/kore/issues/7331). The ticket sets the rule. The spec sets the six stages.

- Spec: [spec(agent-runtime): run each agent session in a throwaway agent sandbox, in six stages](https://github.com/corekraft/kore/issues/7318)
- Map: [map(agent-runtime): the tickets of the six stages of the agent runtime](https://github.com/corekraft/kore/issues/7328)

This plan is the gate in Rule 1 of the spec. It is not a seventh stage. No ticket changes kore-agent-runner until owner-main approves it. The spike is a ticket, so the gate covers the spike too.

The plan adds no code. It changes no host. Its facts come from a read-only report of 2026-12-20, from 04:21Z to 04:23Z. A fact from that report is a snapshot. Each snapshot number says so.

Each part of this plan has a fixed place. Part 11 holds every open point. Each open point has a name and a question for owner-main.

## 1. Current State of kore-agent-runner

### The virtual machine

- kore-agent-runner is an Incus virtual machine on kore-epyc. Its limit is 24 vCPU and 60 GiB. It sits on the bridge incusbr-agents, at address 10.82.0.10. Its SSH port answers on the tailnet only. Source: `infra/hosts/vps/roles/epyc-vms/defaults/main.yaml`.
- The repo calls the VM "the host" in some places. See conflict C-1 in part 11.

### Kubeconfig on the runner

- The file `~/.kube/config` exists on the runner. Owner-main checked it. Owner-main read no credential in it.
- The file names one cluster, at `https://127.0.0.1:46739`. The file has the date 2026-12-17.
- That cluster is a local test cluster on the runner. It is not kore-nonprod and it is not kore-prod.
- Rule 3 of the spec is not broken. No agent holds a kubeconfig of kore-nonprod or kore-prod.
- Check: no kubeconfig on the runner names a nonprod or prod server. The check runs before Stage 1. Its result goes on the ticket of this plan. Owner-main names who runs it. See open point O-23.

### k3s membership

- The runner is not a member of any k3s cluster. At the snapshot, the host has no k3s binary, no k3s unit and no `/etc/rancher` folder.
- The k3s role does not run on the runner. The README says the k3s virtual machines of kore-epyc are not built yet.
- The host has a k3d cluster named kore-local. The cluster does not run. It is a local cluster and is not a member of kore-nonprod.

### Taints

- No taint exists in code and none exists on the host.
- The accepted decision [kore-agent-runner becomes the tainted agent sandbox node of kore-nonprod](https://github.com/corekraft/kore/blob/docs/agent-runtime-domain/docs/domains/host-node/decisions/0317-kore-agent-runner-becomes-the-tainted-agent-sandbox-node-of-kore-nonprod.md) does not yet apply to the host.

### Kubelet reservation

- No kubelet reservation for the runner exists in code.

### Ansible role

- The play "Converge the agent runner VM" in `infra/hosts/vps/epyc.yaml` runs these roles: base, sshd, hc, agents, agents-housekeeping and epyc-guest-keys.
- The README of `infra/hosts/vps` runs the play with `ansible-playbook --diff epyc.yaml`. No mise task runs it.
- The firewall of the runner is not in the virtual machine. It is the table `inet kore_epyc` on kore-epyc, in `infra/hosts/vps/roles/epyc-network/templates/nftables.conf.j2`. The virtual machine runs no nftables.
- The join rule allows TCP 10250 and UDP 8472 from kore-nonprod. It exists only as a render, in `infra/hosts/vps/test/agent-join-access.nft.j2`. It is not live.

### What runs on the runner

- The runner has 21 lane state files in `~/lanes`. Snapshot, 04:22Z.
- The runner has 26 live hc terminals and 7 hidden finished terminals. Snapshot, 04:22Z.
- The runner has 163 worktrees under `.claude/worktrees`. Snapshot, 04:23Z.

## 2. Where the Lanes Run During the Move

The lanes run on kore-agent-runner, outside agent sandboxes, until their own move is proven. The ticket states this rule.

A lane keeps its worktree and its checkout on the runner until Stage 6.

No stage stops a running lane. The spec states this rule. Stage 4 moves one lane. The spec does not say how the host sessions of that lane end. See open point O-15.

The lane green-main-lead runs on kore-agents, not on kore-agent-runner. The lane lists in `~/lanes/SPLIT.md` show it. Part 9 has the lane set.

## 3. The Six Stages

Each stage lists its steps, its check and its way back. The way back is the rollback line of the ticket. The check is the done condition of the spec.

### Stage 1: Spike

A stronger session runs the spike. The spike is research with a live risk to the lanes. Its steps run in this order.

1. Owner-main gives the start with a `Start:` comment on the spike ticket. See part 10.
2. Confirm that the lanes are quiet, as part 5 defines quiet.
3. Tell owner-relay for kore-agent-runner that the spike starts.
4. Save the output of `nft list ruleset` and `iptables-save` to a file. The snapshot folder has no default. See open point O-11.
5. Check that Docker and k3s use the same iptables backend before the install.
6. Run the canary in check mode once on the host, before the install. It must pass.
7. Run the check mode of the install with `--diff`, and post its diff on the ticket of this plan. Then run the install from git through Ansible. The install uses `--disable traefik,servicelb`. The cluster and service CIDRs must overlap neither the Docker bridges nor the VM network. Part 7 sets this order for every host step.
8. Run the canary again after the install. If a check fails, the canary runs the uninstall and restores the saved rules.
9. Answer the six questions with numbers. Write the answers in one decision record.

The decision record refines [Agents run in throwaway smolvm agent sandboxes on Kubernetes, and tokens stay outside the sandbox](https://github.com/corekraft/kore/blob/docs/agent-runtime-domain/docs/decisions/0316-agents-run-in-throwaway-smolvm-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md).

The canary checks these items in check mode. It tests github.com and api.anthropic.com, with 10 seconds for each. It runs `hc ls`. It checks that the lane terminal named in `CANARY_LANE_TERMINAL` appears in the list. On any failure, it runs the uninstall and restores the saved rules.

The variable `CANARY_K3S_UNINSTALL` sets the uninstall that the canary runs. Point this variable at `k3s-agent-uninstall.sh`, the uninstall script that the k3s installer writes for an agent node. The canary defaults to `/usr/local/bin/k3s-uninstall.sh`. A separate ticket changes that default.

The spike installs a standalone server, not an agent node. Its uninstall script may therefore be `k3s-uninstall.sh`, not `k3s-agent-uninstall.sh`. Owner-main decides which script the spike canary uses. See open point O-22.

**Check:** the spike session removes standalone k3s. The canary passes. The live rules equal the saved rules. The check for equal rules is the canary mode `rules-equal`.

**Way back:** the canary uninstall and the saved rules.

### Stage 2: Dark Build and Node Join

The dark build ships `apps/agent-runtime` behind one flag in kore-nonprod. The runner joins kore-nonprod as a tainted node. The work divides into these items.

1. The API starts, gets, lists and stops agent sandboxes. `harness session spawn` calls it.
2. The list gives each entry these fields: suborg, lane, product and idea labels, holder, state, size, start time and links.
3. The warm pool holds 2 agent sandboxes. The `factory` suborg has a quota of 8. Every other suborg has a quota of 0.
4. The Images domain builds and signs the agent sandbox image.
5. The token path follows the answer of the spike. The model key of the `factory` suborg comes from the secrets store.
6. One interim grant list covers the `factory` suborg: Anthropic, git on `corekraft/kore`, and `gh`. Identity owns and approves the list.
7. The join is a decision item with a render. Rule 2 of the spec applies. Owner-main answers the decision before any build ticket for the join exists. The render shows the access that the join adds. It applies nothing.
8. After owner-main answers, Ansible from git joins the node.

The same run sets the taint. It sets the default-deny networking for each agent sandbox. It sets the kubelet reservation of about 30 GiB. Access from kore-nonprod to the runner covers the kubelet and the cluster network. The runner gives no access to kore-prod.

**Check:** the flag is off and no user sees a change. The API answers in a render and in tests. The node joins kore-nonprod with the taint and the reservation.

**Way back to Stage 1:** the flag turns off. `k3s-agent-uninstall.sh` removes the node. The firewall change only adds a rule, so the rule comes out. The lanes never stop. Open points O-12 and O-13 cover the uninstall script and the stop of a failed join.

### Stage 3: Slice Proof

One writer session runs in an agent sandbox that the API started. This is a `shape:live-proof` ticket. Its control group is a writer session that does the same work on the host.

**Check:** a live run shows all of these:

- The agent sandbox shows in the owner's Herdr with no manual step.
- The writer opens a pull request through its grants.
- The transcript is in SeaweedFS, and the OpenTelemetry data is in the telemetry stack, before the agent sandbox ends.
- The ledger keeps a pointer to the archive.
- The agent sandbox leaves Herdr when it ends.
- The agent sandbox holds no token. A test reads the whole guest and finds none.

**Way back to Stage 2:** the flag turns off. A running agent sandbox archives and ends. The lanes stay on the host.

### Stage 4: One Lane Moves

One lane moves into agent sandboxes, its lead included. The lead holds a grant to steer the writers that it starts. No other agent sees those agent sandboxes. The kubelet reservation goes down by the memory of the moved lane. Part 9 gives the memory of each lane.

Owner-main names the lane. The plan does not name it. See open point O-4.

**Check:** the lane delivers a pull request from agent sandboxes only. No other lane notices the move.

**Way back to Stage 3:** the lane starts its sessions on the host again. Its worktree and its checkout stay on the host until Stage 6. The reservation goes up again by the same amount.

### Stage 5: All Lanes Move

The lanes move one at a time. After each move, the kubelet reservation goes down by the memory of that lane. The list API becomes the source of lane agents for the Lanes product. The order of the moves is open. See open point O-5.

**Check:** no lane runs on the host outside an agent sandbox.

**Way back to Stage 4:** one lane at a time returns to the host. The reservation goes up by the memory of that lane. The agent runtime keeps the lanes that stay.

### Stage 6: The Host Is Clean

The worktrees, the checkouts and the bare agent tooling leave kore-agent-runner. Before each removal, the ticket names its target. The ticket shows that the target holds nothing that is not pushed to git or archived. The ticket removes one class at a time: worktrees first, then checkouts, then tooling.

**Check:** the runner holds no worktree, no checkout and no bare agent tooling. The runner has no kubelet reservation.

**Way back to Stage 5:** Ansible from git rebuilds the host tooling. Each lane returns to the host from git. The data of each session is in the archive.

What Stage 6 does with each worktree and checkout is not in the ticket. See open point O-16.

## 4. What a Failed Join Does

The ticket states the rule. The join stops itself, and the lanes keep running. `k3s-agent-uninstall.sh` removes the node. The firewall rule that the join added comes out.

These points are not in the repo:

- The mechanism that stops the join is not in the repo. See open point O-13.
- The k3s installer writes `k3s-agent-uninstall.sh` for an agent node. That script is not in the repo or on the host. The canary default is `k3s-uninstall.sh`, the uninstall of a server. The default must change, and a separate ticket changes it. See conflict C-4.
- The firewall rule lives on kore-epyc, not in the runner. The join rule is a render only. Removing the rule needs a run of the kore-epyc play. See open point O-10.

**Check after a failed join:** the node is absent from kore-nonprod. The rule is absent from the firewall of kore-epyc. The lane terminals are still listed. The canary check passes.

## 5. What Stops the Agent Lanes, and for How Long

### Quiet

The lanes are quiet when all of these are true:

- No writer, judge or researcher session runs on the runner.
- Every lead sits at an idle prompt.

Quiet applies before each host step, and it holds until the step ends.

### The stop time

The stop time is the time that the lanes are quiet for each host step. The plan does not guess it.

The dry run does not exist yet. It is a step of this plan:

1. Run the steps of one host step in check mode on the runner, with `--diff`.
2. Time the quiet period that the steps need.
3. Post the time on the ticket of this plan.

Owner-main names who runs the dry run. The number stays an open point until the dry run posts it. See open point O-9.

### Other stops

- The spec says that no stage stops a running lane. The spec does not give a duration for any stop of a lane.
- The firewall rollback timer on kore-epyc is 300 seconds. It is a firewall timer, not a lane stop.
- The canary checks of github.com and api.anthropic.com time out after 10 seconds each. These timeouts are not lane stops.
- An agent sandbox ends after 2 hours idle or 24 hours alive. That rule ends agent sandboxes. It does not stop lanes.

## 6. Data and Worktrees That Must Survive Each Step

Each row names one item that must survive. Each column names one stage. "Keep" means the item stays unchanged in that stage.

| Item | Where it is | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Lane worktrees (163 at the snapshot) | `.claude/worktrees` on the runner | Keep | Keep | Keep | Keep for the moved lane | Keep for each lane that stays | Ticket removes them; outcome open, O-16 |
| Lane checkouts | Under each lane's worktree | Keep | Keep | Keep | Keep for the moved lane | Keep for each lane that stays | Ticket removes them; outcome open, O-16 |
| Main checkout | `/home/agent/development/corekraft/kore` | Keep | Keep | Keep | Keep | Keep | Keep; Ansible does not restore it |
| Ledger | `.kore/state/ledger.jsonl` in the main checkout | Keep | Keep | Keep | Keep | Keep | Keep; no role writes it, O-17 |
| Identity file | `~/.config/kore/identities.sops.json` | Keep | Keep | Keep | Keep | Keep | Keep; Ansible does not restore it |
| Age key | `~/.config/sops/age/keys.txt` | Keep | Keep | Keep | Keep | Keep | Keep; Ansible does not restore it. [decision(secrets): record the age key on kore-agent-runner as an exception, or move the identity store into the secrets store](https://github.com/corekraft/kore/issues/7802) tracks the runner key |
| Lane state files | `~/lanes` | Keep | Keep | Keep | Keep | Keep | Keep; Ansible does not restore it |
| hc terminal state | Under `/run/user/1001` | Keep | Keep | Keep | Keep | Keep | State path not named in repo, O-20 |
| Saved rules of the spike | A file in the snapshot folder | Write before install | Keep | Keep | Keep | Keep | Keep until the spike ends, then owner-main decides |
| The gh and claude sign-ins | Each user account on the runner | Keep | Keep | Keep | Keep | Keep | Entered by hand; Ansible does not restore them |

Nothing on the disk of an agent sandbox outlives it. The data of an agent sandbox lives in the archive. The ticket and the spec give that rule.

The kubeconfig at `~/.kube/config` exists on the runner. It names only the local test cluster. Part 1 states the check. See conflict C-5.

## 7. Who Runs Each Step

Each host step runs by Ansible from git. Nobody changes the host by hand.

### Every host step

Every host step, in every stage, runs in this order:

1. Owner-relay runs the Ansible run in check mode with `--diff`, from git.
2. Owner-relay posts the diff on the ticket of this plan.
3. Owner-relay runs the real run, from git.

No host step runs before the check mode posts its diff. Each stage step that changes the host repeats this order.

### Who runs each step

- **Owner-relay** runs each Ansible run on kore-agent-runner and on kore-epyc, from git. Owner-relay runs the check mode before the real run.
- **Owner-main** gives the spike start. Owner-main answers the join decision. Owner-main names the lane of Stage 4 and the order of Stage 5. Owner-main approves this plan.
- **A stronger session** runs the spike ticket.
- **Writer sessions** run the Stage 2 tickets. Each ticket is small enough for one writer session.
- **The canary** is not run by any named person or process. Nothing in the repo runs or copies it. See open point O-11.

## 8. The Three Readings

The ticket gives three readings of the spec. Owner-main confirms each reading or changes it. Each reading is open until owner-main decides.

1. **Rule 1 covers the spike.** The spec reads Rule 1 to cover the spike. So this plan comes before the spike start. Owner-main: confirm or change.
2. **Rule 3 allows a kubeconfig for the spike.** The spec reads Rule 3 to allow the kubeconfig that standalone k3s writes for the throwaway spike cluster. Owner-main checked the file `~/.kube/config`. It names only the local test cluster at `https://127.0.0.1:46739`, and it has the date 2026-12-17. Rule 3 is not broken. Owner-main: confirm or change.
3. **The spike ends with standalone k3s removed.** The later join cannot share the host with a standalone server. Owner-main: confirm or change.

Open points O-1, O-2 and O-3 hold these questions.

## 9. The Lane of Stage 4, the Order of Stage 5, and the Memory of Each Lane

Owner-main names the lane of Stage 4 and the order of Stage 5. The plan does not choose. See open points O-4 and O-5.

The memory below is a snapshot. It is the sum of the resident memory of the Claude processes in each working directory, at 2026-12-20 04:21:57Z. Resident memory counts shared pages. So each sum is an upper bound.

| Working-directory group | Memory, GiB (snapshot) | A lane of [GitHub App per Lane Plan](27-github-app-per-lane.md) by name |
| --- | --- | --- |
| agent-runtime-lead | 1.14 | Yes |
| prod-path-lead | 0.88 | Yes |
| main checkout | 0.84 | No. It is the main checkout |
| feature-flags-lead | 0.63 | Yes |
| undercurrent-lead | 0.57 | Yes |
| data-lead | 0.56 | Yes |
| attachment-lead | 0.51 | Yes |
| products-lead | 0.47 | Yes |
| names-lead | 0.47 | Yes |
| ci-queue-stats | 0.39 | No |
| lanes-lead | 0.38 | Yes |
| yaml-readers | 0.37 | No |
| spawn-budget-read | 0.37 | No |
| uc-release-6776 | 0.36 | No |
| restore-check-append-only | 0.36 | No |
| grants-pool-libs | 0.36 | No |
| grants-7819 | 0.34 | No |
| lanes-build-files | 0.33 | No |
| cap-sandbox-image | 0.31 | No |
| services-block | 0.30 | No |

Three more groups exist at the snapshot. Node wrapper processes use 3.36 GiB across 42 processes. They may belong to lanes. Two Java processes use 1.66 GiB, and nobody has identified them. Four herdr-core processes use 0.07 GiB.

Snapshot totals at 04:21:45Z: the host has 58.84 GiB in total. It uses 23.59 GiB, has 5.99 GiB free and has 35.24 GiB available. It has no swap.

The reservation starts at about 30 GiB. At the snapshot, 58.84 GiB minus 30 GiB leaves about 28.84 GiB for every other use. The used memory at the snapshot was 23.59 GiB. See conflict C-6.

## 10. The Spike Start

The spike starts only when all of these are true. Rule 5 of the spec sets them.

1. Owner-main gives the start with a `Start:` comment on the spike ticket.
2. The lanes are quiet, as part 5 defines quiet. The dry run posts its stop time. See open point O-9.
3. The spike session tells owner-relay for kore-agent-runner before the start.
4. The spike session saves the output of `nft list ruleset` and `iptables-save` to a file.
5. The canary is ready and passes once on the host before the install.

The number of the spike ticket is not in the spec or in the report. See open point O-6.

## 11. What Stays Open

Each open point has a name and a question for owner-main. Each conflict has a name and a question for owner-main.

### Open points

- **O-1 Rule 1 covers the spike.** Does this plan come before the spike start? Owner-main: confirm or change reading 1 in part 8.
- **O-2 The spike kubeconfig.** Owner-main checked `~/.kube/config`. It names only the local test cluster. Does Rule 3 hold for the spike on this reading? Owner-main: confirm or change reading 2 in part 8.
- **O-3 Standalone k3s removed.** Does the spike end with standalone k3s removed? Owner-main: confirm or change reading 3 in part 8.
- **O-4 The lane of Stage 4.** Which lane moves first, with its lead? Owner-main names it.
- **O-5 The order of Stage 5.** In which order do the other lanes move?
- **O-6 The spike ticket.** What is the number of the spike ticket? The spec and the report do not name it.
- **O-7 The approval route.** The ticket asked for an `Approved:` comment on the issue. Owner-main now wants a pull request. Which route approves this plan?
- **O-8 Quiet.** Part 5 defines quiet: no writer, judge or researcher session runs on the runner, and every lead sits at an idle prompt. Does owner-main accept this definition?
- **O-9 Stop time.** What is the measured stop time for each host step? No dry run exists yet. Owner-main names who runs the dry run in part 5. The number stays open until the dry run posts it.
- **O-10 The Ansible runs.** Owner-relay runs `epyc.yaml` from git. Owner-relay runs the check mode with `--diff` first, posts the diff on the ticket of this plan, and then runs the real run. Owner-main: confirm this order.
- **O-11 The canary.** Who runs the canary, and where is its snapshot folder? `CANARY_SNAPSHOT_DIR` has no default, and nothing runs or copies the canary.
- **O-12 The uninstall script.** The k3s installer writes `k3s-agent-uninstall.sh` for an agent node. The name is not in the repo or on the host. Who checks that the script exists before a join?
- **O-13 The failed join.** What stops a failed join? The ticket says that the join stops itself. No mechanism is in the repo.
- **O-14 The reservation.** What is the basis of the kubelet reservation of about 30 GiB? The repo has no counterpart.
- **O-15 The host sessions of the moved lane.** How do the host sessions of the Stage 4 lane end? The spec says no stage stops a running lane. The report guesses that they stop at the cut-over. Owner-main decides.
- **O-16 Stage 6 and the worktrees.** What does Stage 6 do with each worktree and each checkout? The ticket keeps them until Stage 6 and does not say more.
- **O-17 The ledger.** No role writes the ledger on the runner. The copy timer runs on kore-agents. Where does the ledger live after the move?
- **O-18 The firewall play.** The kore-epyc play that holds the firewall has no mise task in the repo. Owner-relay runs it with `ansible-playbook`. Does owner-main accept that as the run route?
- **O-22 The spike uninstall script.** The spike installs a standalone server. Its uninstall may be `k3s-uninstall.sh`, not `k3s-agent-uninstall.sh`. Which script does the spike canary use?
- **O-23 The kubeconfig check.** Who runs the check that no kubeconfig on the runner names a nonprod or prod server, and where is its result posted?
- **O-24 The canary default.** A separate ticket changes the canary default from `k3s-uninstall.sh` to `k3s-agent-uninstall.sh`. Which ticket is it?
- **O-19 The lane set.** Which set of lanes does Stage 5 move? [GitHub App per Lane Plan](27-github-app-per-lane.md) names ten lanes. The report counts 21 lane state files. `SPLIT.md` lists seven product lanes. Owner-main names the set.
- **O-20 The hc state path.** Where is the hc state of the runner? The repo does not name it.
- **O-21 access-grants-lead.** [GitHub App per Lane Plan](27-github-app-per-lane.md) names this lane. No working-directory group in the report matches it. The groups named grants-pool-libs and grants-7819 might belong to it. Owner-main decides.

### Conflicts

- **C-1 Host or VM.** The spec calls kore-agent-runner "the host". The repo calls it a virtual machine on kore-epyc, and the runner's firewall lives on kore-epyc. Does "the host" in the rules mean the virtual machine, kore-epyc or both?
- **C-2 Memory total.** The repo gives 60 GiB, the Incus limit. `SPLIT.md` gives 58 GiB. The snapshot gives 58.84 GiB. Which total does the reservation use?
- **C-3 Free or available.** The spec says "about 6 GiB free" and "about 36 GiB free". The snapshot shows 5.99 GiB free and 35.24 GiB available. Which measure does the spec use?
- **C-4 Uninstall script.** The spec and the ticket name `k3s-agent-uninstall.sh` for the join. The canary default is `k3s-uninstall.sh`, which uninstalls a server. Owner-main says that the canary variable must point at `k3s-agent-uninstall.sh`. Which script does the spike use? See O-22.
- **C-5 Kubeconfig on the runner.** `~/.kube/config` exists on the runner. Rule 3 says that no agent has a kubeconfig. Owner-main checked the file and read no credential. The file names only the local test cluster at `https://127.0.0.1:46739`, dated 2026-12-17. Owner-main: confirm that Rule 3 is not broken.
- **C-6 Reservation.** The spec's reservation of about 30 GiB leaves about 28.84 GiB at the snapshot total. The snapshot used 23.59 GiB. Is 30 GiB the right start value?
- **C-7 No stop, and a moved lane.** The spec says no stage stops a running lane. Stage 4 moves a lane whose host sessions end. Which rule holds for the moved lane?
- **C-8 Lane set.** [GitHub App per Lane Plan](27-github-app-per-lane.md) names ten lanes. The report counts 21 lane state files and seven product lanes in `SPLIT.md`. Which set do Stages 4 and 5 use?
