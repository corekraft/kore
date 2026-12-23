---
status: accepted
summary: agent-runtime does all of GitHub for a marked agent sandbox, which reaches no GitHub host; a result goes only to a private holding repository, and reaches corekraft/kore only through one script after a fresh reader session accepts it.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0360: agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it

Owner-main ruled for this design on 2026-12-23.

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
- [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](https://github.com/corekraft/kore/pull/8498)

## Context

A marked agent sandbox is an agent sandbox with the mark for sign-in. The owner signs in to Claude Code in it. So one credential is inside it, as [the recorded exception for the Claude sign-in of the owner](https://github.com/corekraft/kore/pull/8498) permits.

No agent client runs a command in such a sandbox. It gets its work by [a call that takes only the number of a ticket](https://github.com/corekraft/kore/issues/8519). The work must still come out.

A sandbox that reaches GitHub can read text of an unknown account. It can also send its credential to an account of an attacker, with a token that such a text gives.

## Decision

### GitHub

- The egress list of a marked agent sandbox holds no host of GitHub.
- The image of the sandbox holds the build tools. A tool does not download from GitHub at run time.
- agent-runtime does all of GitHub for the sandbox. It reads the ticket, its comments and the source of `main` with no token.
- It keeps only the text of trusted accounts, by the rule of the author check of the harness.
- No token of GitHub enters an agent sandbox.

### One call

- One call gives the work and reads its state. Its body holds only the number of the ticket.
- The work outlives the request. The service takes the result out later.
- The answer holds a state, a link and, for a refused result, a fixed code. It holds no text from the sandbox.

### The result is not trusted

- The sandbox gives a list of changed files. The service writes nothing to disk, runs no git and runs no code from it.
- The service refuses the whole result for any of these:
  - an absolute path, a `..` part or a `.git` part, in each letter case
  - a symbolic link or a submodule
  - a change below `.github/`, `.claude/`, `skills/`, `tools/harness/`, `tools/kore/.husky/` or `infra/hosts/`
  - a change of `.mise.toml`, `AGENTS.md`, `CLAUDE.md`, `.gitattributes` or `.gitmodules`
  - a result over the limit of files, of one file or of the total size
  - a secret, which includes the forms of a Claude credential.
- A secret hit warns the owner without the value, and the sandbox takes no more tickets.
- A changed `package.json`, lock file, Gradle file or Dockerfile is not refused. The service names it to the reader.

### The holding repository

- The service writes only to a private holding repository of corekraft, with Actions off.
- The GitHub App of the service writes contents there. It has no right on `corekraft/kore`.
- There is no mirror of `corekraft/kore`. A holding commit holds the changed files and a manifest.
- The manifest holds the base commit id. For each file it holds the path, the mode and the digest, or `deleted`.
- The service builds the commit with the Git Data API of GitHub. It never forces a branch.

### From the holding repository to kore

1. A fresh reader session, not the lane, reads the full diff. It posts a verdict that names the holding commit.
2. For the first ticket, owner-main also reads the diff.
3. The lane runs one script from `main`. No lane builds the commit by hand.
4. The script first gives a diff against the base, and makes no commit.
5. The script builds the commit on exactly that base, in a new worktree. It checks each file against the manifest of the commit that the verdict names.
6. A difference stops the script. It only writes files and commits, with hooks off. It installs nothing and runs nothing.
7. A merge of `main` comes only after the commit exists.

Nobody runs anything from the result before the verdict.

The script stops for each of these, and a test shows each one:

- a file that changed after the verdict
- a file that the manifest does not name
- a wrong mode
- a deletion of a file that does not exist
- a path outside the tree.

### What this record changes in the two records

[The record that adopts Agent Substrate](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md) says that the egress gateway adds a credential to a request of a sandbox. For GitHub and a marked agent sandbox, that does not apply. The gateway adds no credential of GitHub. The sandbox reaches no host of GitHub. agent-runtime does that work itself, as one more part of the one API.

Also, [the recorded exception for the Claude sign-in of the owner](https://github.com/corekraft/kore/pull/8498) lists GitHub as an allowed destination. That record is in an open pull request. This record removes GitHub for a marked agent sandbox. Its other conditions stay.

## Why the Git Data API can hold the commit

The documents of GitHub say these things. No test has used a real holding repository yet.

- A tree with no base tree holds only the entries that the call gives.
- A commit can have no parent, or one parent. So a holding commit needs no history of `corekraft/kore`.
- A reference cannot start in an empty repository. So the holding repository needs one first commit.

## Risks that stay

- An agent can encode the credential in a file, so that no scan finds it. The reader can miss it. A move to `corekraft/kore` then publishes it.
- After the verdict, the change runs in CI and in the evidence workflow, as each other change does. The reader is the gate before that.
- A comment of a lane can steer the agent, because the lanes post with a trusted login.

Look at these again before the second sandbox.

## Consequences

- Owner-main creates the holding repository and the GitHub App. This record permits no install and no platform up.
- The service needs a path to the key of the App. The key lives in the secrets store.
- A network policy must let the service reach the API of GitHub. It must not let a marked agent sandbox reach it.
- A lane needs a reader session for each result. So a result waits for a second session.
- A later record must decide this again before a second marked sandbox.
