---
status: accepted
summary: Kore publishes no image that holds Claude Code, and the workflow of the agent-writer image refuses such an image before its push.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0352: Kore publishes no image that holds Claude Code

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

## Context

The image `ghcr.io/corekraft/agent-writer` is public and holds Claude Code.
It also holds files that accept the prompts of Claude Code.
The image of the agent sandbox in `apps/agent-runtime/image` uses it as its base.
A push of such an image gives a copy of Claude Code to each person who pulls it.

## Decision

Kore publishes no image that holds Claude Code.
owner-main ordered this on 2026-12-23, on the ticket [the agent-writer image holds no Claude Code, and its workflow refuses an image that does](https://github.com/corekraft/kore/issues/8482).

- The Dockerfile of `agent-writer` installs no Claude Code and writes no file that accepts a prompt.
- Its workflow reads the file list of each layer of the built image before the push.
- The workflow pushes and signs nothing when a layer holds a file of Claude Code.

## Consequences

- An image that Kore builds gives an agent sandbox no Claude Code.
- How an agent sandbox gets Claude Code, when it needs it, is not decided.
- The check reads paths only. It does not find Claude Code under a different name.
- The image of the agent sandbox stays on the old base until a later change moves its `FROM` line. No person pushes an image from that base.
- This decision deletes no published image. The owner decides on that deletion.
