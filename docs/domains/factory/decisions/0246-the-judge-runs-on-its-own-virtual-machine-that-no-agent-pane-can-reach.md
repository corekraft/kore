---
status: accepted
summary: The judge runs on its own virtual machine on kore-vps, and no agent pane on kore-agents can read its key.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0246: The judge runs on its own virtual machine that no agent pane can reach

Source: [Judge and merge, in the Agent Delivery Loop Plan](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

## Context

The key of the judge is the private key of the App `kore-judge`. It is also the access token of the judge machine user. Each pane on kore-agents runs as the user `agent`. The judge runs in a pane on that host today.

These are the paths from a pane to the key of the judge. For each path, we state what we could confirm.

1. The user `agent` reads the identity store and the age key that opens it. **Confirmed.** The identity store is `~/.config/kore/identities.sops.json`, and the age key is `~/.config/sops/age/keys.txt`, as [Role identities](../../../operations/role-identities.md) says.
2. The user `agent` is in the group `docker`, and that group gives root rights on kore-agents. **Membership confirmed:** the [agents role](../../../../infra/hosts/vps/roles/agents/tasks/main.yaml) adds `agent` to `docker`. **Root rights not tested here.**
3. A pane starts a judge pane, and the harness then gives that pane the rights of the judge. **Start confirmed:** the orchestrator step `spawn-judge` starts a judge pane. **Grant of rights not traced.**
4. A pane types text into a judge pane. **Not confirmed.** We found no code for this path.
5. A pane reads the environment of a judge process, because the two run as the same user. **Not tested.** No one has tried this path.

## Decision

The judge moves to its own virtual machine, named kore-judge, on kore-vps. No agent pane runs there.

- The judge host accepts no connection from kore-agents.
- The judge host reads its work from GitHub. It reads no text from a pane. It reads only the number of a pull request.
- The judge host runs only the copy of the harness that a hand apply installed. It runs no file from a pull request head.
- The judge host does not merge on a verdict alone when a key on kore-agents can post that verdict.
- Before the flag `factory-merge` turns on, the principles review and its key also move to the judge host. The rule for that merge is [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md).

## Consequences

- We refuse a second user on kore-agents. The group `docker` gives root rights, so a second user stops nothing until the panes lose Docker.
- We refuse a token broker. Each pane can call it.
- The move is reversible. It only adds a machine. The machine stores no data that we need to keep.
- Hostile text in a pull request can still mislead the judge.
- Each pane can still ask for a judge.
- A pane holds a GitHub token. We did not test whether that token can merge.
