---
summary: An admission policy refuses the delete of a namespace with content, a CRD in use or a protected resource, and limits a scale-down
hypothesis: An admission policy refuses three deletes: a namespace with content, a custom resource definition in use, and a resource that the platform marks as protected. It also limits how much one action can scale down. Then a destruction needs consent in the cluster, and not only in the CLI.
expected-outcome: In audit mode the policy finds the deletes that it would refuse. On kore-nonprod in enforce mode, it deletes nothing in each refused case.
measurement: In audit mode, count the deletes that the policy would refuse over two weeks. Then on kore-nonprod, try each refused case and check that each resource stays.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5515
---

# Idea 0275: The cluster refuses destructive deletes

## Context

Lane: tenancy-lead. Now the CLI asks for consent before a destruction, and a second consent for retained data. The cluster itself does not refuse a destructive delete. The policy starts in audit mode.
