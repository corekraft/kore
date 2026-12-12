# Kore CLI (`cli`)

Part of the [Context map](context-map.md).

An operator runs one `kore` command that coordinates upstream tools, with
structured output, pinned contexts, consent before destruction, validation
before any mutation and actionable errors.

- Evidence: ADRs 0001, 0002, 0012, 0021 (the portability check, which refines
  0012), 0036.
- Next to the 16: each domain owns its own commands; the CLI owns the command
  table, output, contexts, the injectable runner, journals and locks. What the
  commands converge is the catalog engine's.
- Code: the `cli*`, `context*`, `output*`, `mutation*`, `flags*`, `commands.ts`
  and `index.ts` modules in `tools/kore/src/cli/` (each `commands-*.ts` stays
  with the domain whose command it is), `tools/kore/src/diagnostics/**`, the
  `runner*`, `journal*`, `lock*`, `processes*`, `retry*`, `request-timeout*`
  and `watchdog*` modules in `tools/kore/src/runtime/`, and the `validate*`,
  `schema-subset*`, `overlay-*` and `environment-errors*` modules in
  `tools/kore/src/config/`.
- Items: none.
