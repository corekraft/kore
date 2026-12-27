---
status: accepted
summary: The portability check skips YAML comments only in upstream copies of platform charts, and a projected token audience is lower-case words joined by hyphens.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0408: Upstream YAML comments are skipped and audiences are named by format

Source: [`infra/plans/2-implementation.md` § Step 14: Portability and Resilience Validation](../../../../infra/plans/2-implementation.md#step-14-portability-and-resilience-validation)

Refines: [Render for portability and redact rendered output](0021-render-redaction-and-portability-rendering.md)

## Context

The portability check scans each platform chart for provider names, such as k3s, GKE and local-path. Some platform charts hold an upstream copy of a vendored manifest under `upstream/`. The copy stays unchanged, so its comments cannot be edited to drop a provider name. A comment renders nothing, so it cannot reach a cluster.

The golden-path workload chart refused a projected token audience with a list of two Kubernetes values. That list named a vendor in the template, and it missed other bad values.

## Decision

1. A projected token audience is lower-case words that one or more hyphens join. The chart refuses every other value and names the example in its message. The template names no vendor, and the refusal is no weaker than before.
2. The portability check skips a YAML comment, also one behind a value, only in a `.yaml` or `.yml` file below `infra/charts/*/upstream/`. It parses each such file and scans the YAML it writes back without comments. It does the same, one level deep, for a text under a key that ends `.yaml` or `.yml`. It scans whole each file and each such text that does not parse. Every other file, and all other content, stays under the full refusal.

## Consequences

- An upstream copy stays unchanged when its comments name a provider.
- The check still refuses a provider name in a value of an upstream file, and in a block text under another key. It still refuses a comment in a template of a Kore chart.
- An audience with no hyphen, such as `registration`, is refused.
