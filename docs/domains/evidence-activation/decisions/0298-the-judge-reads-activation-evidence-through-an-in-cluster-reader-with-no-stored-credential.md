---
status: proposed
summary: On kore-vps the judge reads activation evidence through an in-cluster reader that keeps no credential outside the cluster, and a git change removes the reader.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0298: The judge reads activation evidence through an in-cluster reader with no stored credential

Source: [Decision: Who rotates and who revokes the read credential that the judge reader uses on kore-vps, and does the decision of 2026-12-17 answer that?](https://github.com/corekraft/kore/issues/6324)

Refines: [The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md). This ADR refines that ADR. It does not replace it.

## Status

Proposed on 2026-12-17. Owner-main chose option B on 2026-12-17. Issue: [Decision: Who rotates and who revokes the read credential that the judge reader uses on kore-vps, and does the decision of 2026-12-17 answer that?](https://github.com/corekraft/kore/issues/6324).

## Context

[The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) says the judge reads Prometheus through `kubectl port-forward` on the environment's kube context. That path needs a credential on the delivery host. The credential must let its holder open a forward to a pod. Someone must then rotate it and revoke it.

The issue weighed two options. A stored read credential on the delivery host needs a person to rotate it by hand, and nothing sets a schedule for that. Its role must also allow a forward to any pod in the observability namespace. That namespace holds the collector's OTLP receivers, which have no authentication. A holder of the credential could then write forged evidence through them.

Owner-main chose option B on 2026-12-17. Issue: [Decision: Who rotates and who revokes the read credential that the judge reader uses on kore-vps, and does the decision of 2026-12-17 answer that?](https://github.com/corekraft/kore/issues/6324). The reader keeps no credential outside the cluster. A git change removes the reader.

## Decision

- **An in-cluster reader reads the evidence.** On kore-vps a reader runs inside the cluster. For an activation window, it reads the platform-produced series that [The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) names.
- **The reader keeps no credential outside the cluster.** The reader has no token, key or kubeconfig. Neither the delivery host nor git holds one for it.
- **A git change revokes the reader.** A change in git removes the reader and its access. The judge merges that change like any other change. A git revert of that change restores the reader.
- **Nobody rotates a credential, because the reader has none to rotate.** The only token involved is the one that Kubernetes mounts into the reader's pod. Kubernetes renews that token. No person rotates it. This ADR names no rotation owner.
- **The reader cannot write evidence.** The reader reads Prometheus only. It has no right to forward to a pod, and no route to the collector's OTLP receivers.
- **The judge reads through the reader.** On kore-vps the judge asks the reader for the series of each activation window. It computes the verdict from the answer and records the outcome as the refined ADR says. The judge holds no credential for the reader, and it runs no `kubectl port-forward` to Prometheus. The brief that builds the reader sets how the judge's request reaches it.
- **This ADR decides kore-vps only.** It does not decide kore-nonprod or kore-prod.

## Consequences

- The delivery host holds no standing credential that reads the evidence.
- No person rotates a credential for the evidence path on kore-vps.
- Revoking the reader takes one git change, and a git revert undoes it.
- On kore-vps, the refined ADR's bullet about the configured context no longer applies. Its other bullets stand.
- The reader, its deployment and the transport from the judge to the reader need their own brief. Its tests come from that brief.
