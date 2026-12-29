---
status: accepted
summary: Kore publishes no image that holds Claude Code, and the workflow of the agent-writer image refuses such an image before its push.
date: 2026-12-23
last-verified: 2026-12-29
---

# ADR 0367: Kore publishes no image that holds Claude Code

Source: [`infra/plans/28-agent-runner-migration.md` § Stage 1](../../../../infra/plans/28-agent-runner-migration.md#stage-1-spike)

## Context

The image `ghcr.io/corekraft/agent-writer` was public and held Claude Code.
It also held files that accept the prompts of Claude Code.
The image of the agent sandbox in `apps/agent-runtime/image` used it as its base.
A push of such an image gives a copy of Claude Code to each person who pulls it.

## Decision

Kore publishes no image that holds Claude Code.
owner-main ordered this on 2026-12-23, on the ticket [the agent-writer image holds no Claude Code, and its workflow refuses an image that does](https://github.com/corekraft/kore/issues/8482).

- The Dockerfile of `agent-writer` installs no Claude Code and writes no file that accepts a prompt.
- Its workflow reads the file list of each layer of the built image before the push.
- The workflow pushes and signs nothing when a layer holds a file of Claude Code.

## Consequences

- The image of an agent sandbox holds no Claude Code. It starts from a pinned plain image.
  [The image of an agent sandbox holds no Claude Code, and each sandbox gets the pinned release](0371-the-image-of-an-agent-sandbox-holds-no-claude-code-and-each-sandbox-gets-the-pinned-release.md)
  gives each sandbox the pinned release.
- `apps/agent-runtime/image/claude-release.json` names that release by its version and its sha256.
- The check reads paths only. It does not find Claude Code under a different name.
- This decision deletes no published image. The owner decides on that deletion.
