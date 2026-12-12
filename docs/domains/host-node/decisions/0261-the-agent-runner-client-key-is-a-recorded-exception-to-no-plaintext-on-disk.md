---
status: accepted
summary: The agent runner's client key sits as a file under its user's kube directory and inside its kubeconfig, a recorded exception to "secrets never touch disk in plaintext", because kubectl reads its credential from that file and the rights and the 30-day life bound a leak.
date: 2026-12-12
last-verified: 2026-12-12
---

# The agent runner client key is a recorded exception to no plaintext on disk

Source: the ticket [feat(host): give the agent runner a bound-role client certificate and kubeconfig for kore-nonprod](https://github.com/corekraft/kore/issues/4994), and the advisor's decision on it ([comment](https://github.com/corekraft/kore/issues/4994#issuecomment-7652156432)).

Refines: the rule "secrets never touch disk or git in plaintext" in [`AGENTS.md`](../../../../AGENTS.md). Follows the same form as [The OpenBao static seal key is a recorded exception to no plaintext on disk](../../secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md).

## Status

Accepted on 2026-12-12 by the advisor on the ticket, as written.

## Context

The agent runner reaches the API of the non-prod cluster with a client certificate. The playbook issues the certificate. kubectl reads its credential from a kubeconfig file. The key that pairs with the certificate must sit in that file, or beside it. No secret store on the runner holds the key yet.

## Decision

- **One exception, named.** The client key of the agent runner, as a file under the runner user's kube directory, and the kubeconfig that embeds it. No other secret gains this exception.
- **Placement.** The playbook makes the key on the agent runner VM. The key never leaves that VM. The runner user owns the key, with mode 0600, in a 0700 directory. The runner user owns the kubeconfig too, with mode 0600. The tasks that touch them run under `no_log: true` and `diff: false`.
- **What the key can do.** Its certificate is for group `kore-runner`, valid 30 days, and issued again when fewer than 7 days remain. The group may create namespaces cluster-wide. It may get and delete the proof namespace. It may use deployments, services, configmaps, secrets, pods and pod logs in that namespace alone. It has no cluster-admin binding.
- **Limit.** A compromise of the runner VM reads the key and acts with those rights on the non-prod cluster until the certificate expires. It reaches no other cluster: the kubeconfig names the non-prod cluster alone, and that cluster's CA signs the certificate.
- **Owner.** The prod-path lead, on the advisor's decision recorded on the ticket.

## Proof for the lanes

The proof runs on the agent runner with its own kubeconfig file:

`kubectl --kubeconfig ~/.kube/kore-nonprod.yaml get pods --namespace golden-path-proof`

The file names the context kore-nonprod as its current context. The runner does not merge the file into its default kubeconfig, so the kubeconfigs of other clusters stay as they are. The group has no right on nodes, so a proof that reads nodes fails.

## Consequences

- The rule "secrets never touch disk or git in plaintext" has a second recorded exception. Any other plaintext secret on disk is still a violation.
- The role's spec checks that every task touching the key or kubeconfig sets `no_log` and `diff: false`, and that the kubeconfig is mode 0600.
- When the agent runner gets a secret store, the key moves there and this exception closes.
