---
status: accepted
summary: The T3 Code home directory on kore-agent-runner, which holds the T3 Connect account token and the provider session store of the user agent, is a recorded exception to secrets living only in the store, and it ends when the owner's provider sessions move behind the secrets API.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0470: The T3 Code home on kore-agent-runner is a recorded exception to secrets living only in the store

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md).

Source: [`docs/operations/t3-code.md`](../../../operations/t3-code.md)

## Context

T3 Code 0.1.18 runs on kore-agent-runner as the headless coding-agent server. On 2026-12-29 the owner was asked: "May the T3 Code sign-in stay on kore-agent-runner, outside the secrets store, until sign-ins move behind the secrets API? Every agent running as the agent user there could read it." The owner answered: "2 yes for now till thr signin moves to sexretd". The server drives the coding agents the owner is already signed in to.

The user `agent` owns the T3 Code home, `~/.t3`, on kore-agent-runner. It holds the T3 Connect account token and the provider session store. That state is a secret value outside the secrets store. [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) allows a secret outside the store only when a recorded exception names it. No recorded exception named the T3 Code home before this record.

The owner completes the T3 Connect pairing and the provider sign-in on their own device. The user `agent` runs neither the pairing nor the sign-in. No secret enters git, and the agents role writes only the pinned runtime under `~/.t3/runtime/versions` and its marker, never the account token or provider session store.

## Decision

- **What.** The T3 Code home directory `~/.t3` on kore-agent-runner, owned by the user `agent`. It holds the T3 Connect account token and the provider session store.
- **Where.** On kore-agent-runner only, at `/home/agent/.t3`, owned by the user `agent`. No other host holds a copy of this state.
- **Until when.** Until the owner's provider sessions move behind the secrets API.
- **Who ends it.** The owner ends the exception when the provider sessions move behind the secrets API. At that point the T3 Connect token and the provider sessions leave `~/.t3`, through the secrets API, and `~/.t3` holds no secret value.
- **What replaces it.** The owner's provider sessions and the T3 Connect token behind the secrets API.

**Who can read it.** The user `agent` and so each agent that runs as this user, root on the host, each process that can get root, and the administrator of the computer that runs the host can read the state in `~/.t3`. The owner can read the T3 Connect account and the provider sessions through their own device and account.

**Rotation and revoke.** The owner ends a T3 Connect pairing on their own device and signs out the provider sessions there. A leak has one answer: revoke the T3 Connect pairing and sign out the provider sessions, then remove `~/.t3` on the host and pair again on the owner's device.

**What keeps the state out of git.** The agents role installs only the pinned T3 Code 0.1.18 runtime under `~/.t3/runtime/versions/0.1.18` and its `.install-complete` marker. It creates no T3 Connect account token or provider session file. No secret of `~/.t3` is in a git file, log, message or pull request.

## Consequences

- The T3 Code home `~/.t3` on kore-agent-runner stays outside the secrets store under this record, and only under this record. Any other reader, host, copy or use is a violation.
- The exception ends when the owner's provider sessions move behind the secrets API. After that, this home holds no secret value, and a later state that holds one needs a new decision of the owner.
- The user `agent` does not run `t3 up` and does not sign in to T3 Connect. Only the owner completes the pairing on their own device.
- The pin and the install steps are in [`docs/operations/t3-code.md`](../../../operations/t3-code.md).
