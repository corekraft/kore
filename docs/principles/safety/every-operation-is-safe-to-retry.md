# Every operation is safe to retry

Each operation on Kore is idempotent, like a safe API. The same request, sent
one time or many times, leaves Kore in the same state. This rule applies to each
infrastructure change, to Kore itself, to each API service that Kore hosts, to
each agent and to each backup.

Kore stores the desired state and the progress of each operation. Kore computes
the next step from that stored state, and the same state always gives the same
step.

- **Resume.** An operation that stopped partway continues from the stored state.
  Any agent can continue it from any machine, without a manual repair.
- **Late retry.** A newer change stays when an old request arrives again. Each
  request has an ID. When Kore completed that request before, it returns the
  stored result. Each request that changes a resource names the version of the
  resource that it starts from. Kore refuses the request when that version is
  not the current one.
- **Controllers.** A controller such as Argo CD always applies the newest desired
  state from its source. For a controller, the source does the version check.
- **Failure.** A failed operation keeps the last good state. The error tells the
  caller if a retry can help.
- **Agents.** An agent does not give the same output each time. Thus Kore stores
  the result of each completed step, and a retry reads that result.

Each kind of operation has three tests that prove this rule:

- **Send twice.** The test sends the same request two times. The second request
  has no effect.
- **Stop and run again.** The test stops the operation partway and runs it again.
  The final state is the same as after a run that did not stop.
- **Send late.** The test sends an old request after a newer change. The newer
  change stays.

Part of the [Safety principles](README.md).
