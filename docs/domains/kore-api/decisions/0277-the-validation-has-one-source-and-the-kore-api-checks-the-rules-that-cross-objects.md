---
status: proposed
summary: The CRD schema and its CEL rules check one object, the Kore API checks each request against them, and the Kore API also refuses a change whose service quotas in a suborg sum to more than the suborg quota.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0277: The validation has one source, and the Kore API checks the rules that cross objects

Source: [`infra/plans/15-next-horizon.md` § Step 2](../../../../infra/plans/15-next-horizon.md#step-2-organization-and-service-platform-apis)

## Context

This decision follows [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190). That spec makes the Kore API the only writer of tenant objects. A tenant object must pass the same checks when a person, an agent or a pipeline writes it.

Today `kore validate` checks the records in git. Its cross-file rules, in `tools/kore/src/config/cross-file-rules.ts`, check each service's requests against the quota of its suborg, one service at a time. They also check the suborg quotas against the capacity of each environment. [One node capacity is a declared budget that quotas enforce and memory favours the cluster](../../host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md) sets that rule.

Kubernetes has no quota for a tree of namespaces. Under the spec, each service gets its own namespace, so no object limits the sum of the service quotas in a suborg.

## Decision

- The CRD schema and its CEL rules hold the rules of one object. The Kore API validates each request against the same schema. `kore validate` reads the same schema for the records in git.
- The Kore API also checks the rules that cross objects: the grants, the unique names and the quota sum.
- The quota sum is a new cross-object rule of the Kore API. The Kore API refuses a change when the sum of the service quotas in a suborg is more than the suborg quota. The rule is not moved from `kore validate`.
- The per-service fit, which checks one service's requests against the quota of its suborg, stays in `kore validate` for the records in git. The Kore API checks it too.
- The capacity check, which compares the suborg quotas with the capacity of an environment, stays with the Kore records. A suborg comes from a Kore record until Undercurrent is public, as the spec states.
- Admission is the last check. Admission refuses a tenant object that fails one of these rules.

## Consequences

- A person, an agent or a pipeline gets the same refusal for a change that breaks a rule.
- `kore validate` checks the per-service fit for the records in git. This decision does not add the quota sum to `kore validate`.
- Each rule has one place. The schema and its CEL rules check one object, and the Kore API checks the rules that cross objects.
