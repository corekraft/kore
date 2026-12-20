---
status: accepted
summary: The registration readers read each Service record as YAML through one module that loads the pinned yaml package only when a record is parsed; other readers stay JSON-compatible.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0321: The Service records are read as block-style YAML through one pinned module

Source: [`infra/plans/2-implementation.md` § Step 6](../../../../infra/plans/2-implementation.md#step-6-repository-and-local-cluster-foundation)

Refines: [Implement `kore` as a Node.js TypeScript executable](0001-kore-typescript-cli.md)

## Context

The owner's style rule puts a YAML collection that spans lines in block style. The Service records in `infra/services` are JSON documents, because their readers call `JSON.parse`. [Implement `kore` as a Node.js TypeScript executable](0001-kore-typescript-cli.md) says kore reads JSON-compatible YAML with the built-in parser and has no runtime dependency. A block-style record needs a YAML parser. The kore-backup image copies no `node_modules`, and its entry reaches the Service readers.

## Decision

- Each Service record is read as YAML with the `yaml` package, pinned at exactly 2.9.1 in `tools/kore/package.json`. The parser uses the core schema, unique keys and no aliases.
- One module, `tools/kore/src/config/yaml-record.ts`, loads the package with a dynamic import. The two registration readers, which check each Service record in `service-registrations.ts` and `service-organization.ts`, go through it. No other module imports the package.
- The package loads only when a record is parsed. The kore-backup entry starts without it, because backup never reads a Service record.
- A failed load gives an error that names the kore-backup image and the package, with no stack trace. A record with a syntax fault gives an error that names the file and the fault.
- Other records stay JSON-compatible. Their readers change in a later change.

## Consequences

- kore has one runtime dependency. The [CLI charter](../CHARTER.md) says so.
- A Service record in block style reads to the same object as its JSON form.
- The readers that still parse a Service record as JSON are the attachment request reader, and the golden-path readers of the database claims, of the undercurrent record and of the app migrations. A block-style record is refused by them with a JSON error. No Service record is block style yet, so nothing breaks today. Converting the records waits until those readers go through the one module.
- A new reader of a Service record goes through the one module. The kore-backup entry must still start without `node_modules`, and its proof spec checks that.
- Duplicate keys and aliases are refused. `JSON.parse` accepted duplicate keys without a message. The records in `infra/services` have neither.
