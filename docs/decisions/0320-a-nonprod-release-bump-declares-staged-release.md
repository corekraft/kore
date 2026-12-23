---
status: accepted
scope: platform
summary: A bump of one release file on nonprod declares Safety pattern staged-release. The judge and pr open accept it for a diff of exactly one nonprod release file whose body names a byte-identical prod render and the release file as the revert. It is additive: the verdict of each earlier pattern is unchanged.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0320: A nonprod release bump declares staged-release

## Status

Accepted with the change that adds it. Owner-main confirms the safety pattern of that pull request before it merges.

## Context

A bump of a release file on nonprod met two refusals. The feature-flagged pattern needs a flag in the diff, and the expand-contract pattern needs a merged expand step. Owner-main gave a per-pull-request override each time.

## Decision

1. **A diff fits staged-release when it changes one file.** The file is a release file under `infra/environments/nonprod/services/`. A diff that holds any other path, or a second release file, does not fit.
2. **The body shows the prod render and the revert.** It holds one line `Prod render: byte-identical`, and one line `Revert: <path of the release file>`. The previous release file is the revert. `pr open` and the judge refuse the pattern without both lines.
3. **The render line is the writer's own.** The judge does not rerun the render, and it states that in its verdict.
4. **The pattern is additive.** It adds one value to the pattern list. Each earlier pattern keeps its match rule.

## Reason

A nonprod bump changes what runs on nonprod only. The byte-identical prod render shows that prod is untouched, and git revert of the one file restores the previous release. No earlier pattern states that claim, so the override was the only route.
