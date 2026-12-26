---
status: accepted
summary: The relay must type into Claude Code only when hc and the screen both show an empty input line, the screen check can only refuse, and a new pin of Claude Code or hc needs its screens probed again. The relay also holds the work of a ticket and builds its list of changed files.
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

This record also gives the relay the work of a ticket. That changes the same rule
of that record: the relay does more than forward.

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

The relay also holds the work of a ticket. It does these things itself:

- It takes the ticket text and the source on `PUT /work/<number>`, unpacks the
  source and makes one base commit with `git`.
- It holds one open ticket at a time and keeps its state in a file. So a restart
  of the relay loses no ticket, and a replaced ticket does not start again.
- It gives the state on `GET /work/<number>`. When the work ends, it uses `git`
  to find the files that differ from the base commit, and it gives out those.
- It gives out no file of a result over 200 changes, 1 MiB in one file or 5 MiB
  in total.

The relay does this work for these reasons:

- An agent sandbox reaches no host of GitHub. So agent-runtime must bring the
  ticket and the source to it.
- The command route of the relay takes 64 KiB and gives back 512 KiB. A source
  or a result does not fit in these limits.
- The base commit, the files of the agent and `git` are all in the agent sandbox.
  So the relay finds the changed files there and sends only those.

The relay runs as the user of the agent. So the agent can change the files that
the relay holds. The limits of the relay make no result safe. The service must
check each file of a result before it uses it.

The work of a ticket ends only when Claude Code creates the empty file
`~/ticket/done`, as the sentence asks. The turn state of `hc` does not end the
work. A turn also ends when Claude Code waits for an answer of the owner. The
relay builds the result of a ticket one time. Each later `GET` gives the same
result.

The relay takes a ticket only when the folder of the running Claude Code is
exactly `~/work`. The relay refuses a folder above or below `~/work`. The relay makes
`~/work` when it starts terminal `main`, and it refuses to start `main` when it
cannot make the folder. The reason is that Claude Code takes the folder where it
starts as its project.

The relay refuses a run number below the highest run number that it started.
agent-runtime gives each new run a higher run number, so a run that a newer run replaced
does not start again. The run number is not the number of the ticket, so work on
an older ticket can start after work on a newer one. The service always uses
run number 1 for the one ticket of a sandbox, on `PUT /work/1`.

The relay takes a source with plain names only. A plain name has printable ASCII
characters, and no part that is empty, `.`, `..` or `.git`. The relay takes only
files and folders. It refuses a link or another kind of member. The reason is that
no file may land outside the source folder or in a `.git` folder.

The relay takes at most 1200 files of a source, 2 MiB in one file and 12 MiB in
total. It answers 400 and names the limit that the source breaks. The changes of
a result have their own limits: 200 files, 1 MiB in one file and 5 MiB in total.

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
- The relay now keeps state and runs `git`. Its tests must cover a stop in the
  middle of a change.
- An agent sandbox that ends before agent-runtime takes the result loses it.
