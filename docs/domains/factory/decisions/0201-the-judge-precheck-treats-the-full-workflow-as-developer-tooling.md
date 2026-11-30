---
status: accepted
summary: The full-suites workflow is dispatch-only with contents: read and runs no cluster, so its exact file is developer tooling under ADR 0099; this refines ADR 0099 as ADR 0112 does for the live workflow.
date: 2026-11-30
last-verified: 2026-11-30
---

# ADR 0201: The judge precheck treats the full workflow as developer tooling

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [ADR 0099](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md)

## Context

`.github/workflows/full.yml` runs only on `workflow_dispatch`. It runs the full
suites that `harness queue merge` relies on (#2238, PR #2570) on a hosted runner
with `contents: read`, uses no secrets, and runs nothing in a cluster. ADR 0099
lists the developer tooling the precheck leaves out of the behavioural paths, and
ADRs 0105, 0112, 0196 and 0199 each added one more entry. Without this one, a diff
that edits only this workflow is read as behavioural and cannot match its truthful
`no-behaviour-change` declaration.

## Decision

- `.github/workflows/full.yml`, that exact file, is developer tooling. The
  precheck matches it with the anchored pattern `(check|full|nightly|integration)\.yml$`
  and nothing broader.
- Anything else stays product: `full.yaml`, `full-deploy.yml`, `full.yml.bak`,
  a nested path, and a copy under another directory such as
  `docs/.github/workflows/full.yml`.

## Consequences

- A diff that edits only this workflow matches `no-behaviour-change`.
- If the workflow later gains a push or schedule trigger, write access or
  secrets, this entry must be revisited, since the precheck would no longer
  catch it.
