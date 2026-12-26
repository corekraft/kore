---
status: accepted
scope: platform
summary: A tool under tools/ is written in TypeScript. After the first sign-in the three Python tools and the shell and .mjs files each get a conversion or a written reason, and a check refuses every other file.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0424: A tool in this repository is written in TypeScript

The owner decided this rule on 2026-12-26.

Refs #9276

## Context

The tools under `tools/` use TypeScript, shell, JavaScript modules and Python. Three tools are Python: `tools/agent-runtime-notices`, `tools/agent-terminal` and `tools/image-secret-scan`. They hold 24 Python files.

## Decision

- Each new tool under `tools/` uses TypeScript.
- The rule does not cover a program inside an image (`apps/*/image`), because it is not a tool.
- The three Python tools stay Python until their conversion.
- The rule covers shell and `.mjs` files too. The owner said that they get a linter too. `tools/kore` and `tools/harness` hold 18 shell files and 22 `.mjs` files today. Five of the shell files are commit hooks in `tools/kore/.husky` with no file ending.
- The rule refuses a new file of these kinds.
- This record names no file as a lasting exception. Each file gets its decision in the conversions.

## Order of work

1. This record and the line in `AGENTS.md`.
2. The conversions, after the first sign-in of the owner in the agent sandbox (see [feat(agent-runtime): a person signs in to Claude Code from the terminal of an agent sandbox, and a list shows each sandbox that waits for it](https://github.com/corekraft/kore/issues/8474)). Nobody changes the language of these files before that; a fix in the present language stays allowed. First the three Python tools, with one pull request for each tool. Then the shell and `.mjs` files, in small groups.
3. Then a check that refuses a tool file in another language. It starts in audit.

In the conversions, each shell and `.mjs` file gets one of two results. Its conversion to TypeScript, or one written reason why TypeScript cannot do its work. Examples of such a reason are a start file that must run before a build, and a script for a host without Node. The list of reasons is short and names each file. The check refuses a file that is not on the list. The list of Python files is empty.

A conversion holds these conditions.

- A file that guards a merge or a commit: before the switch, both versions run side by side.
- `tools/image-secret-scan`: before the switch, the two versions scan the same images and give equal findings.
- A test holds the two ends of `apps/agent-runtime/image/ws.py` and its TypeScript side together.
- `tools/agent-terminal`: the lanes lead and the agent runtime lead do this work together.

One older record stays in force until the conversion of `tools/agent-terminal`:

- [The command that opens the terminal of a marked agent sandbox is a Python program, and not a command of the Kore CLI](../domains/agent-runtime/decisions/0378-the-command-that-opens-the-terminal-of-a-marked-sandbox-is-a-python-program-and-not-a-kore-cli-command.md)

The record of that conversion replaces it. It also answers whether `kore login` is the place of that command.

## Consequences

- Until the check exists, a review holds this rule.
- Each conversion makes the number of files in other languages smaller. No Python file stays when the check starts.
