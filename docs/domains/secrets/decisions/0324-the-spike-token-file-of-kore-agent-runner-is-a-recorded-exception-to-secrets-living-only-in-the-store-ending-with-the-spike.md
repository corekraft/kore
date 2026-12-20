---
status: accepted
summary: The spike token file of kore-agent-runner, a 24-hour ServiceAccount token for the spike cluster, is a recorded exception to the rule that secrets live only in the store, and it ends when the spike ticket closes.
date: 2026-12-20
last-verified: 2026-12-20
---

# The spike token file of kore-agent-runner is a recorded exception to secrets living only in the store, ending with the spike

Owner-main approved this on 2026-12-20 under the delegation for rule exceptions.

Source: [Agent Runner Migration Plan, Stage 1: Spike](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike). The request is [decision(secrets): record the spike token file of kore-agent-runner as an exception, ending with the spike](https://github.com/corekraft/kore/issues/7931). The ticket [feat(host-node): the tasks of the spike credential and the removal of the k3s links, off by default](https://github.com/corekraft/kore/issues/7929) builds the spike credential tasks. That ticket tests this contract.

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a key only when a recorded exception names it. This record is that exception.

## Context

The spike session runs as the user `agent` on kore-agent-runner. The session has no root. The spike runs standalone k3s, a throwaway cluster. The session needs a narrow credential for that cluster.

The credential is a ServiceAccount token in a file on disk. The token is not in the secrets store. This record names the token as an exception, for the spike only.

## Decision

- **Token source.** The token comes from `kubectl create token`. Its lifetime is 24 hours.
- **ServiceAccount.** The token is for the ServiceAccount `spike` in the namespace `agent-runner-spike`, and for no other account. The ServiceAccount has no cluster-wide role beyond reading nodes and managing RuntimeClasses.
- **One file.** The token lives in one file: `/home/agent/.kube/spike.yaml`. Its mode is 0600. Its owner is `agent`. No other file holds the token.
- **No printing.** No task, test or log prints the token. Each Ansible task that holds the token has `no_log: true`.
- **No renewal.** The token has no automatic renewal. It expires 24 hours after `kubectl` creates it.
- **Who can read it.** The owner `agent` can read the file. Root can read it too.
- **Who deletes it.** Ansible deletes the file in two cases: when the flag `agent_runner_spike_access` goes off, and when the canary or an operator uninstalls k3s. No other step deletes it.
- **Rotation.** The token does not rotate under this exception. When it expires, the file holds a token that no longer works, until Ansible deletes the file.
- **End.** The exception ends on the day that owner-main closes the ticket [spike(agent-runtime): answer the seven questions of the spike on standalone k3s on kore-agent-runner](https://github.com/corekraft/kore/issues/7335).

## Consequences

- A compromise of the agent user reads the token. The token has only the rights of the ServiceAccount `spike`, and it expires 24 hours after `kubectl` creates it.
- Git holds no token, no encrypted blob and no sops file for this token.
- [AGENTS.md](../../../../AGENTS.md) names this record in its Secrets list.

## When this record ends

The exception ends on the day that owner-main closes the ticket named in the Decision section.

This record does not make anyone delete the file on that day. Until Ansible deletes the file, it can still hold the token after the exception ends. Owner-main has to decide who deletes the file at that point, and when.
