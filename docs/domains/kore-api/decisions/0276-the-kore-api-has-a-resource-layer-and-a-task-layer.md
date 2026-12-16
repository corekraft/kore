---
status: proposed
summary: The Kore API offers tenant objects through an idempotent resource layer and a task layer whose verbs each end in a resource apply, both generated from one operation catalog.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0276: The Kore API has a resource layer and a task layer

Source: [`docs/domains/kore-api/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

## Context

The spec is [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190).
It lets a team change its services, databases, names, grants and secret references
through the Kore API. Systems and the delivery loop need a plain write of each
object. People and agents need verbs that have a name, a dry run and a next step.
One API serves both, and each operation reads the same in every surface.

## Decision

The Kore API has two layers.

- **The resource layer** applies, gets and deletes objects in the shape of their
  CRDs. Each call is idempotent. Systems and the delivery loop use this layer. It
  is also the escape hatch.
- **The task layer** offers verbs such as `app create`, `service deploy`,
  `db add`, `name claim`, `grant`, `secret ref`, `promote`, `status` and
  `teardown`. Each verb ends in a resource apply, so both layers reach the same
  object state.

One operation catalog defines every operation. It generates the CLI commands, the
MCP tools and the REST endpoints, so the three stay the same. This ADR names the
catalog and its role. The [contract step of the spec](https://github.com/corekraft/kore/issues/5190)
fixes its format.

Each task:

- is idempotent by name;
- accepts `--dry-run`, which returns the diff and the validation result;
- gives JSON output;
- gives each error its field path, its cause and its fix;
- returns an operation id when it runs long, and `wait` follows that id;
- names the next step in each result.

## Consequences

- A caller can use either layer. Both end in the same objects, so a task and a
  resource apply of one object cannot disagree.
- Change an operation once, in the catalog. The catalog sends the change to the
  CLI, the MCP tools and the REST endpoints together.
- Each task is safe to rerun, as [Every operation is safe to retry](../../../principles/safety/README.md)
  requires.
- The Kore API gives structured results and actionable errors, as
  [Structured output](../../../principles/code/README.md) and
  [Errors are actionable](../../../principles/code/README.md) require.
- No surface can ship before the catalog exists. The contract step must fix its
  format first.
