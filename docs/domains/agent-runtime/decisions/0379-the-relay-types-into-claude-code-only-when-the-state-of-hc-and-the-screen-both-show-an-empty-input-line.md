---
status: accepted
summary: The relay types into Claude Code only when hc and the screen both show an empty input line, the screen check can only refuse, and a new pin of Claude Code or hc needs its screens probed again.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0379: The relay types into Claude Code only when the state of hc and the screen both show an empty input line

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

This record adds one rule to the decision
[agent-runtime does all of GitHub for a marked agent sandbox](https://github.com/corekraft/kore/pull/8579),
which has the number 0360. The ticket is
[feat(agent-runtime): a marked agent sandbox gets its work by ticket number only](https://github.com/corekraft/kore/issues/8519).

This record also changes one rule of
[agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
That record says that the relay in the agent sandbox only forwards to the `hc`
server. Now the relay also checks the state and the screen before it types, and
it refuses when they do not show an empty input line. The reason is that `hc`
alone does not show this, as the Context says. The check runs in the relay,
because the relay is next to `hc`. So little time passes between the check and
the sentence.

## Context

The relay gives Claude Code its work as one fixed sentence in the terminal that
the owner leaves open. The ruling of owner-main is that the relay types only when
Claude Code waits at its input. The owner sees and answers each prompt. A sentence
must not answer a dialog or change a line that a person wrote.

Claude Code reports its state to `hc`. That state alone is not enough. A probe
of Claude Code 2.1.357 under `hc` 0.1.23 showed that `hc` reports `idle` in
each of these, and `hc send` types into each of them:

- the input line holds text
- a `/model`, `/config` or `/help` menu is open
- the rewind list or the full transcript is open.

Two other designs exist. The relay can trust the state of `hc`, which types into
text and menus. Or the relay can start its own Claude Code with no permission
prompts, which passes over prompts that the owner must see.

## Decision

The relay types only when all of these are true:

1. `hc` reports that Claude Code is `idle`, `done` or `error`.
2. The screen ends with one empty input line between two rules, and a footer of
   a permission mode.
3. `hc send` runs without `--force`.

The screen check can only refuse. It never permits a type by itself. An unknown
screen refuses, and the relay answers 409 to the call that starts the work of a
ticket.

The check is bound to Claude Code 2.1.357 and `hc` 0.1.23, the versions of the
screen probe. A pin of another version of either one needs the screens probed
again.

The relay code is in
[feat(agent-runtime): the relay types into Claude Code only when its input line waits and is empty](https://github.com/corekraft/kore/pull/8634).
That pull request will add the version test to the agent sandbox image. Until
that test is on main, no test checks the pins, and the writer who changes a pin
probes the screens again. With the test, a pin that differs from these versions
will fail CI.

## Consequences

- A new release can change its screen. The tests of the screen check read
  stored screens, so they do not see the change. Until the version test is on
  main, no test stops a new pin. With it, each new pin will stop until a new
  probe.
- That test will read the two pins. It will not read the versions that run.
  Another Claude Code that a person installs in an agent sandbox gets no refusal
  for its version. The screen check still refuses a screen that it does not know.
- A grey suggestion in the input line reads as text, so the relay refuses.
- A person can press a key between the check and the sentence. This window is
  small, but it is not zero.
