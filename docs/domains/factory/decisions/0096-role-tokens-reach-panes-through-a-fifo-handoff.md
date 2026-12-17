---
status: superseded
superseded-by: docs/domains/factory/decisions/0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md
summary: Refines "Writer panes run under macOS sandbox-exec with a writer token over HTTPS": session spawn gives writer and judge panes their GitHub token through a 0600 FIFO, since herdr offers no argv-free environment; the orchestrator gets none.
date: 2026-11-12
last-verified: 2026-11-12
---

# ADR 0096: Role tokens reach panes through a FIFO handoff

Source: [`infra/plans/11-agent-delivery-loop.md` § Current Limits](../../../../infra/plans/11-agent-delivery-loop.md#current-limits)

Refines: [Writer panes run under macOS sandbox-exec with a writer token over HTTPS](0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md)

> Superseded by [A session's token is made inside its launch wrapper from the identity store](0179-a-session-s-token-is-made-inside-its-launch-wrapper-from-the-identity-store.md). The FIFO path stays in force until the hc-sessions flip, as in [The main session waits and sends through harness tools, not guards](0123-the-main-session-waits-and-sends-through-harness-tools-not-guards.md).

## Context

[Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md) gives writers and the judge their own GitHub identities, and [Writer panes run under macOS sandbox-exec with a writer token over HTTPS](0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md)
has the writer push with a token in `GH_TOKEN`. The owner decided on #336 that
the writer is a GitHub App, `kore-writer`, whose short-lived installation token
`session spawn` mints, and that the judge is a machine user whose fine-grained
PAT sits in the keychain. Neither may be written to disk or put in argv.

Herdr 0.9.0 has no such channel. `pane split --env KEY=VALUE`,
`pane send-text`, `pane run`, `agent prompt` and `agent start -- <args>` all
take their text as argv, which any local process can read with `ps`, the
sandboxed writer included.

## Decision

- The whole mechanism sits behind the `role-tokens` feature flag
  ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)) in
  `infra/environments/local/environment.yaml`, off by default. While it is off
  `session spawn` behaves as before: no keychain read, no token, no FIFO. The
  owner runs the wizard, the orchestrator proves a spawn with tokens, and only
  then `harness flag activate` turns it on (audit before enforce).
- With the flag on, `session spawn` reads the role's identity from the macOS keychain before it
  touches herdr or git: a writer's App id, installation id and private key, or
  the judge's PAT. A missing item stops the spawn with a hint naming
  `tools/harness/wizards/identities.sh`. Every other role, the orchestrator
  included, gets no token and the keychain is not read.
- For a writer the harness signs the App JWT in its own process and requests an
  installation token narrowed to `kore` with contents:write,
  pull_requests:write and metadata:read. The JWT goes to `curl` on stdin.
- The token reaches the pane by FIFO. The harness creates a 0600 FIFO in a 0700
  directory under `<main checkout>/.kore/state/handoff/<name>`, tells the
  pane's shell to `export GH_TOKEN="$(cat <fifo>)"`, and writes the token to
  the FIFO from a process whose stdin carries it. Only the path is ever in
  argv. The directory is removed after the one read, on timeout (10 seconds)
  and on any failure. This happens before the agent starts, so `claude`
  inherits the variable. The pane command fails closed:
  `[ -n "$GH_TOKEN" ] || exit 1`, so a shell that read nothing exits instead of
  leaving `gh` on the owner's login, and spawn reports the failed agent start.
- The wizard stores secrets in the keychain through the stdin of `security -i`.
  The one file that holds a secret is the App's `.pem`, which GitHub makes the
  owner download; the wizard deletes it.

## Consequences

- Nothing is at rest and nothing is in argv: a FIFO holds no data, and the
  token is on stdin of the writing process only.
- Limit: a FIFO is readable by any process with the same user id that opens it
  before the pane does. The 0700 directory and the short window narrow the
  race but cannot close it; whoever wins gets the token, and the pane reads
  nothing and exits (see above), so the loss is visible and the spawn is retried.
- Limit: any agent running as the user can read the keychain items with
  `security find-generic-password -s kore.judge.pat -a kore -w` without a
  prompt, so an unsandboxed writer could read the judge PAT and approve its own
  PR. The `secret-path` guard now blocks `security find-generic-password`
  naming a `kore.*` service, `security dump-keychain` and `security export`, but
  it is only a hint. The boundary is running writers under the [Writer panes run under macOS sandbox-exec with a writer token over HTTPS](0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md)
  sandbox, which denies the keychain. Until then the judge PAT is exposed to
  unsandboxed sessions, which is one more reason the flag stays off until the
  sandbox is wired.
- Limit: when the launcher later wraps the pane in `sandbox-exec` ([Writer panes run under macOS sandbox-exec with a writer token over HTTPS](0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md)),
  the profile must allow reading `.kore/state/handoff/<name>/token` for that
  pane, or the export must run before the wrap. Today the pane's shell is not
  sandboxed, so the read is unrestricted.
- Limit: the token stays in the pane's shell and the agent's environment, so
  anything the agent runs can read it. The App token expires in an hour and is
  limited by its permissions; the judge's PAT does not expire with the pane.
- Limit: `GH_CONFIG_DIR` pointing at an empty directory ([Writer panes run under macOS sandbox-exec with a writer token over HTTPS](0095-writer-panes-run-under-macos-sandbox-exec-with-a-writer-token-over-https.md)) is still the
  sandbox wiring's job.
- Spawning a writer now needs network access to api.github.com and an unlocked
  login keychain.
- The `security -i` and keychain round trip was checked against a temporary
  keychain; creating the App and the machine user by the wizard is a live step
  the owner runs.
- A Linux delivery host has no keychain. There `session spawn` reads the same item
  names from `~/.config/kore/identities.sops.json`, encrypted to the host's own age
  key, one `sops decrypt --extract` per item through the runner (#1439). The
  wizard's `--transfer <user@host>` step fills it from the Mac keychain over ssh
  stdin; see [role identities](../../../operations/role-identities.md). macOS reads the
  keychain as before.
