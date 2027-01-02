---
status: accepted
summary: The gh wrapper refuses gh run watch and gh pr checks --watch for each login with no audit stage, writes one line without content for each call, and does not hold a mint that could not start.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0520: The gh wrapper refuses the watch commands and logs each call

Source: the owner's decision of 2027-01-02, for [Send role sessions from bare gh reads to the cached harness commands, in audit mode](https://github.com/corekraft/kore/issues/4412)

Refines: [A gh wrapper on the agent hosts sends known reads to the kore-reader App](0270-a-gh-wrapper-on-the-agent-hosts-sends-known-reads-to-the-kore-reader-app.md) and [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md)

## Context

All agents on a host share the hourly request limits of GitHub. On 2027-01-02 one `gh run watch` made 47 REST requests in 32 seconds. That is about 5,000 requests in one hour, which is the full limit of one login. `gh pr checks --watch` reads GitHub each 10 seconds for each agent that waits.

`harness flow github-calls` counted 1 call in 24 hours, so the use of the limit could not be measured.

On the same day one caller had no `node` on its PATH. Its mint ended with exit 127. The wrapper held that failure for 60 seconds for all callers, so the reads of all agents went to the owner's login.

## Decision

- **One flag holds the new behaviour.** The harness flag `gh-call-guard` is off in the local overlay when it lands. While it is off or not set, the wrapper runs the watch commands, writes no log and holds each failure, as before. The flag needs `gh-reader-wrapper`. A converge renders it into `~/.config/kore/gh-reader.conf`.
- **The wrapper refuses the watch commands.** `gh run watch` and `gh pr checks --watch` end with exit 64 and a message that names the command to use. The refusal is for each login and each repository. `KORE_GH_READER=off` does not turn it off. `harness pr checks` reads the origin of the current checkout, so the message says to run it from a checkout of the repository that holds the pull request.
- **The refusal has no audit stage.** When the flag turns on, the wrapper refuses at once. The owner decided this on 2027-01-02. One watch can stop the reads of all agents, and each of the two commands has a replacement.
- **A loop of `gh` and `sleep` is not refused.** The call log shows such a loop as many equal calls of one session.
- **The wrapper logs each call.** One line holds the time, the login (`reader`, `login` or `refused`), the session, the role and the command words. It holds no argument value and no answer. The role sets the directory, with one file for each day. When the wrapper cannot write the line, it prints one message and runs the call.
- **A mint that could not start is not held.** Exit 126 and 127 are the fault of one caller. That caller uses the current login, and the next caller mints. Each other failure is held for 60 seconds as before.

## Consequences

- A person on the host gets the same refusal. The real `gh` in the mise directory is not changed.
- A host gets this change when the `agents` role converges there.
- The day files stay until someone removes them.
- A shell whose PATH finds another `gh` first does not reach the wrapper, so its calls are not refused and not in the log.
