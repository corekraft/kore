---
status: proposed
summary: A registration report is stored under the subject key `registration/<kind>/<product>`, apart from the lanes that are posted by hand; a report older than the newest report of its subject is answered with 202 and not stored; each sender may write only the products its subjects setting names.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0448: The registration key is separate from the hand-posted lanes, and a late report is answered but not stored

Source: [`infra/plans/24-undercurrent-cockpit.md` § Owners Register Their Subjects](../../../../infra/plans/24-undercurrent-cockpit.md#step-14-owners-register-their-subjects)

Refines: [A cockpit subject has one opaque key that the BFF mints once, and its records are append-only](../../../decisions/0282-a-cockpit-subject-has-one-opaque-key-that-the-bff-mints-once-and-its-records-are-append-only.md). It sets the key form and the late-report answer for the registration route.

Refines: [The registration route trusts a Kubernetes service account token, checked against the cluster key set](0395-the-registration-route-trusts-a-kubernetes-service-account-token-checked-against-the-cluster-key-set.md). It does not change how a sender proves its identity. It adds which products each sender may write.

## Context

The registration route writes the records that a registering subject sends. The lanes that the board reads are posted by hand, and they have their own subject keys. A registration report must not join those lanes, and it must not read as an older or a newer lane. A sender may send a report late, after a report with a later observation time has already been stored. A replayed report must not add a second row.

Every sender that holds a valid token can reach the route, so the token alone does not say which product it may write. A sender that wrote another product would replace the newest report of that product. The subjects setting therefore names the products of each sender, and a report for any other product is refused.

A malformed entry of the subjects setting, with no subject or no product, is an error in the setting. If the route dropped that entry and kept the others, the operator would take the setting to be in force, and the mistake would show only when a report was refused. Refusing every request until the entry is corrected keeps the mistake visible from the first request, and the route fails closed.

## Decision

A registration report is stored under the subject key `registration/<kind>/<product>`. The key names the kind and the product that the report describes. It is derived, not minted, because the sender names both the kind and the product, so every report for one product and kind lands on the same subject with no lookup. The lanes that are posted by hand keep their own key prefix, and the lanes list takes only the hand-posted lanes. The schema version of a stored record is the schema version of the report. The source version is the schema version of the report and a digest of its body, so the same body sent twice gives the same source version.

The store runs in one transaction. It locks the subject row, then it reads the newest report of the subject. A report whose observation time is earlier than the newest report is answered with 202 and is not stored. Any other report is stored with a link to the newest report that it supersedes, so a changed report with the same observation time is stored. A replay of a stored report adds no row.

Each entry of the subjects setting names what its sender may write. An entry with no equals sign writes only the product of the same name as the subject. An entry of the form `subject=product|product` writes only the listed products. An entry of the form `subject=*` writes every product, and is for the one reader of the platform. A report that names a product the sender may not write is refused with 403 and is not stored. A malformed entry, with no subject or no product, refuses every request until it is corrected.

## Consequences

The lanes that the board reads are not changed by registration reports. A late report is accepted, so a sender needs no retry, and the board shows the newest report only. A sender cannot tell from the answer that its report was not stored. Records that were stored before this decision keep their keys.
