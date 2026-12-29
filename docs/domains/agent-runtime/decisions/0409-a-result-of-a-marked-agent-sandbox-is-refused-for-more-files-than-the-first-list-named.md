---
status: accepted
summary: agent-runtime refuses a result of a marked agent sandbox for more files, paths and package.json content than the first list named, and names a changed check configuration to the reader.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0409: A result of a marked agent sandbox is refused for more files than the first list named

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md)

## Context

The first list names a few folders and files. A tool on the host of the reader
or of the lane reads or runs more files than these by itself.

## Decision

The first list stays. agent-runtime also refuses the whole result for each of
these, in each letter case:

- a path with a character outside printable ASCII
- a path with an empty part or a `.` part
- the same path twice
- a file whose path is also a folder of another file of the result
- a file mode other than `100644` and `100755`
- a change below `infra/environments/`, or of a path above a refused root folder
- agent configuration in each folder: `.claude`, `.codex`, `.agents`, `.gemini`,
  `.cursor`
- editor configuration in each folder: `.vscode`, `.idea`, `.zed`,
  `.devcontainer`
- tool folders: `.husky`, `.direnv`, `.yarn`, `.cargo`, `.gradle`, `.venv`
- more folders: `node_modules`, `.kore`, `mise`, `.mise`, `mise-tasks`,
  `.mise-tasks`
- instruction files: `AGENTS.override.md`, `CLAUDE.local.md`, `GEMINI.md`,
  `.cursorrules`, `.mcp.json`
- environment files: `.envrc`, `.env`, and a name that starts with `.env.`
- package manager files: `.npmrc`, `.yarnrc`, `.yarnrc.yml`, `.pnpmfile.cjs`,
  `bunfig.toml`, `binding.gyp`
- tool files: `rust-toolchain`, `rust-toolchain.toml`, `.tool-versions`,
  `.sops.yaml`, and a name that starts with `.trufflehog-exclude`
- a configuration file of `lint-staged` or `commitlint`.

It also refuses a changed `package.json` that is not a JSON object. It refuses
one that adds or changes `lint-staged`, `commitlint` or one of these scripts:
`preinstall`, `install`, `postinstall`, `prepublish`, `preprepare`, `prepare`,
`postprepare` and `dependencies`. The reason is that an install or a git hook
runs this code before a person decides to run it.

- The service does not refuse a check configuration. It names to the reader, in each
  letter case: `.gitignore`, `.prettierignore`, `sgconfig.yml`, `tsconfig.json` and
  `tsconfig.*.json`. Also `.eslintrc`, `.oxlintrc` and `.prettierrc`, with or without
  an ending. Also each JavaScript or TypeScript configuration of ESLint, oxlint,
  Prettier, Vite or Vitest, Vitest workspaces, and files below `ast-grep` or `semgrep`.

## Consequences

Each rule makes the first list stricter. A lane makes a change of one of these
files outside the marked agent sandbox. Each other change of a `package.json`
passes, and the service names the file to the reader.
