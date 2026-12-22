# Contract: the worker credential

Status: proposed, built against [request(secrets): the token proxy adds a granted credential outside the sandbox for one worker (request from agent-runtime)](https://github.com/corekraft/kore/issues/8317). It adds no code and no access.

The provider is Secrets. The requester is agent-runtime. The reader is the token proxy, which runs outside each sandbox.

The proxy uses the port that exists today. It is `read(suborg, name)` in `apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/credentials/SecretsPort.kt`. It returns one value or nothing.

## The grant name

A name in `shape.secrets` is a grant name. It is also the secret name. Each workload requests its shape. The decision is [The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](../../agent-runtime/decisions/0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md). A grant name asks for access. It gives no access.

Today the code maps each kind to a fixed secret name. The kind `model` maps to `model-key`. The kind `git` maps to `git-token`. The kind `gh` maps to `gh-token`.

## The store path

The store path is under the path of the suborg of the worker. [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) sets it.

## The read

The proxy reads for a worker only when three conditions are true:

- The worker has a binding. The binding did not expire, and no unbind removed it.
- A grant of the worker names the secret.
- Identity did not revoke that grant.

The store knows the suborg. It does not know the worker. So the proxy makes the check for one worker before each read. After an unbind or a revoke, the proxy refuses the next read.

The proxy keeps no value after the request. A value goes only into the outgoing request.

The proxy records the worker, the secret name, the time and the result of each use. It records no value.

No value and no token goes into a sandbox, an argument, git, a log or a message.

## What stays open

- The real adapter is not built. The recommendation is a read of OpenBao with a read-only role for the proxy.
- The reason for this recommendation is this issue.
- [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369).
- That API returns names and versions only, never a value.
- This choice needs a new credential. The owner has not approved a step of it.
- How the proxy knows which sandbox sends a request is open. The record for it is [docs(agent-runtime): the record of how the token proxy identifies one worker with no secret in the sandbox](https://github.com/corekraft/kore/issues/8319).
- The rule for grant names waits for agent-runtime and Identity to confirm it.
- The binding of a worker is not defined in the repository yet. Who creates it, who removes it and where the proxy reads it are open.

## The tests

Today the tests with a fake port in `apps/agent-runtime/src/test/kotlin/dev/kore/agentruntime/credentials/OutboundCredentialsTest.kt` prove the refusals for no grant and for no secret.

No test proves the refusals for an expired binding, a revoke or an unbind yet. No test proves the record of each use yet.

## Names

This page names each issue and decision below by its title, with its link.

| Title, with link | Role here |
| --- | --- |
| [request(secrets): the token proxy adds a granted credential outside the sandbox for one worker (request from agent-runtime)](https://github.com/corekraft/kore/issues/8317) | The request this page answers. |
| [The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](../../agent-runtime/decisions/0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md) | The decision that sets the shape request, with its secrets. |
| [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) | The decision that sets the store path. |
| [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369) | The reason for the recommended read of OpenBao. |
| [docs(agent-runtime): the record of how the token proxy identifies one worker with no secret in the sandbox](https://github.com/corekraft/kore/issues/8319) | The open choice of how the proxy identifies one worker. |
