---
status: accepted
summary: The image of an agent sandbox holds no Claude Code; Kore installs the release of Anthropic that git pins by version and checksum in each sandbox, unchanged.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0371: The image of an agent sandbox holds no Claude Code, and each sandbox gets the pinned release

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

## Context

Kore publishes no image that holds Claude Code. owner-main ordered this on 2026-12-23. The order is on the ticket [the agent-writer image holds no Claude Code, and its workflow refuses an image that does](https://github.com/corekraft/kore/issues/8482).

The image of the agent sandbox used the agent-writer image as its base, so it held Claude Code and files that accept its prompts. A person signs in to Claude Code in an agent sandbox, so a sandbox needs Claude Code. The ticket of that sign-in is [a person signs in to Claude Code from the terminal of an agent sandbox](https://github.com/corekraft/kore/issues/8474).

## Decision

1. The image of an agent sandbox starts from a pinned plain Debian image. It holds no Claude Code and no file that accepts a prompt of Claude Code.
2. Git pins one release of Claude Code by its version and its sha256, in `apps/agent-runtime/image/claude-release.json`.
3. An installer in the image downloads that release from `downloads.claude.ai`, the official host of Anthropic. It installs the file only when its sha256 is the pinned one, and it changes nothing in the file.
4. Claude Code does not update itself in a sandbox.
5. The installer runs in each new sandbox after the egress rules of that sandbox are in place. It does not run when Substrate makes the golden snapshot, so no snapshot holds Claude Code.

## Consequences

- A new release needs a change of the pin in git.
- A sandbox needs `downloads.claude.ai` among the hosts that it may reach.
- The service runs the installer during the start of a sandbox, before the start returns. See
  [The service gives each actor an egress policy from one host list before the actor runs](0373-the-service-gives-each-actor-an-egress-policy-from-one-host-list-before-the-actor-runs.md).
- A start of a sandbox depends on the download host of Anthropic.
- A managed settings file in the image sets the connectors of claude.ai, Artifacts, and the telemetry and other nonessential traffic of Claude Code to off. Only root can change the file. The run that proves the effect with the pinned release is still open.
- It is not proved that `DISABLE_TELEMETRY`, which that file sets, leaves a later OpenTelemetry export on. Prove it before a sandbox depends on that export.
- Only managed permission rules count, so a settings file that a task writes adds none.
- Only managed hooks run, so a settings file that a task writes adds none.
- Claude Code starts in a mode that asks before a change, because a person decides each change. A person can switch it, except to auto mode or bypass mode.
- Auto mode and bypass mode are off, because in those modes Claude Code makes changes without a question to a person.
- The read tool cannot read the settings folder of Claude Code in the home folder, because that folder can hold a sign-in.
- Claude Code offers only the sign-in with a Claude account, because no API key enters an agent sandbox.

## Amendment: the managed settings name the model by an alias

The managed settings name the model alias `sonnet`, not an exact model ID. This is a recorded exception to [Pin everything](../../../principles/platform/pin-everything.md). Decided by: owner, 2026-12-26.

The default model is the alias `sonnet`, not a fixed version. The model behind it can change without a change in this repository. We accept this. A person at the terminal sees the model at the start and can choose another with `/model`. No result enters main without a review. Pin a fixed model when a run must be repeatable.

No record keeps the model ID that a run used. We examine this exception again at each new pin of Claude Code, and before the first run that must be repeatable.

## Amendment: Claude Code starts in auto mode

Source: [Claude Code in the sandbox image starts in auto mode, and a question with no person ends the ticket](https://github.com/corekraft/kore/issues/9481). Date: 2026-12-27.

This amendment replaces the consequences about the start mode and about auto mode. The other consequences stand.

Most of the time no person is at the screen of a sandbox. In the default mode Claude Code asks before most actions, so the work waits. Auto mode is acceptable here for three reasons. The sandbox holds no token but the sign-in of the person. It reaches only the hosts of its egress list. No result enters main without a review. One risk stays: a program in the sandbox can read the sign-in.

Refs #9481

The managed settings set `permissions.defaultMode` to `auto`. They no longer set `disableAutoMode`. Bypass mode stays forbidden by `disableBypassPermissionsMode`. The deny rules do not change.

Auto mode stops the actions that its safety checks block. It runs the other actions without a question to a person. A deny rule for a file read stops only the read tool of Claude Code. It does not stop a program that opens the same file.

Auto mode pauses after many blocked actions. It goes back to questions after 3 blocked actions in a row, or after 20 blocked actions in total. A question waits for a person. The relay types nothing while a question is open.

The footer of auto mode is `⏵⏵ auto mode on (shift+tab to cycle)`. The relay types into an empty input line under this footer, and a test shows it. The footer text comes from the probe of Claude Code 2.1.357 in [the screen of auto mode](../../../../apps/agent-runtime/image/screens/empty-auto.txt). This change did not probe it again. A probe needs a signed-in Claude Code.
