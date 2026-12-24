---
status: accepted
summary: The relay must type into Claude Code only when hc and the screen both show an empty input line, the screen check can only refuse, and a new pin of Claude Code or hc needs its screens probed again.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0379: The relay types into Claude Code only when the state of hc and the screen both show an empty input line

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

This record adds one rule to the decision
[agent-runtime does all of GitHub for a marked agent sandbox](https://github.com/corekraft/kore/pull/8579).
That decision is in a pull request. The ticket is
[feat(agent-runtime): a marked agent sandbox gets its work by ticket number only](https://github.com/corekraft/kore/issues/8519).

This record also changes one rule of
[agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md).
That record says that the relay in the agent sandbox only forwards to the `hc`
server. With this record, the relay must also check the state and the screen
before it types. It must refuse when they do not show an empty input line.
The reason is that `hc` alone does not show this, as the Context says.

The check must run in the relay, because the relay is next to `hc`. So little
time passes between the check and the sentence.

## Context

The relay will give Claude Code its work as one fixed sentence in the terminal that
the owner leaves open. The ruling of owner-main is that the relay types only when
Claude Code waits at its input. The owner sees and answers each prompt. A sentence
must not answer a dialog or change a line that a person wrote.

Claude Code reports its state to `hc`. That state alone is not enough. A probe
of Claude Code 2.1.357 under `hc` 0.1.23 showed that `hc` reports `idle` or
`done` in each of these. `hc send` types into each of them:

- the input line holds text
- a `/model`, `/config` or `/help` menu is open
- the rewind list or the full transcript is open.

Two other designs exist. The relay can trust the state of `hc`, which types into
text and menus. Or the relay can start its own Claude Code with no permission
prompts, which passes over prompts that the owner must see.

## Decision

The relay must type only when all of these are true:

1. `hc` reports that Claude Code is `idle`, `done` or `error`.
2. The screen ends with one empty input line between two rules. Then comes the
   footer of a permission mode or of the shortcuts hint.
3. `hc send` runs without `--force`.

The screen check can only refuse. It never permits a type by itself. An unknown
screen refuses. The relay must then answer 409 to `PUT /work/<number>`, the call
that starts the work of a ticket.

This rule holds for Claude Code 2.1.357 and `hc` 0.1.23, the versions of the
screen probe. A pin of another version of either one needs the screens probed
again.

The pull request
[feat(agent-runtime): the relay types into Claude Code only when its input line waits and is empty](https://github.com/corekraft/kore/pull/8634)
holds the check and its test. The relay calls the check before it types, and the
agent sandbox image holds the check. A test fails a changed pin until a new probe.

The work of a ticket ends only when Claude Code creates the empty file
`~/ticket/done`, as the sentence asks. The turn state of `hc` does not end the
work. A turn also ends when Claude Code waits for an answer of the owner. The
relay takes the result of a ticket only one time.

## Consequences

- A new release can change its screen. The tests of the screen check read
  stored screens, so they do not see the change. A test fails each changed pin.
- The check does not read the versions that run. Another Claude Code that a person
  installs in an agent sandbox gets no refusal for its version. The screen check
  still refuses a screen that it does not know.
- A grey suggestion in the input line reads as text, so the check refuses.
- A person can press a key between the check and the sentence. This window is
  small, but it is not zero.
- If Claude Code does not create the file, the relay gives no result. After the
  turn ends, it says that the work waits for the owner.
