---
summary: The platform-hostname-ownership flag makes the constraint kore-hostname-ownership audit HTTPRoute hostnames in dryrun mode in local
hypothesis: With platform-hostname-ownership on in local, the constraint kore-hostname-ownership audits the hostname of each HTTPRoute in dryrun mode. An HTTPRoute with a hostname outside the zone of its organization is reported as a violation, and the apply is not refused.
expected-outcome: The audit result of kore-hostname-ownership shows the baseline of violations read before the run. After one HTTPRoute with a hostname outside its organization zone is applied, the audit result shows exactly one more violation, and the apply is not refused.
measurement: Live check in local: read the audit result of the constraint kore-hostname-ownership, which runs in dryrun mode, and record its totalViolations as the baseline. Apply one HTTPRoute with a hostname outside its organization zone. Read the audit result again and check that totalViolations is one more than the baseline.
safety-pattern: dark-launched
date: 2026-12-19
issue: https://github.com/corekraft/kore/issues/6748
---

# Idea 0345: The platform hostname ownership constraint audits HTTPRoute hostnames in local

When platform-hostname-ownership is on in local, the platform installs the constraint kore-hostname-ownership in dryrun mode. The constraint matches only HTTPRoute objects of the group gateway.networking.k8s.io. It does not match a Service claim. It checks the hostname of each HTTPRoute against the zone of the organization that owns the route.

The baseline is not zero. The proof run on [Capability request: name the live check and the idea record that prove policy-inventory in one local run](https://github.com/corekraft/kore/issues/6719) showed it. The audit read totalViolations as 6 before any new object. All 6 are HTTPRoutes outside the zone of their organization. None of them names a reserved label.

The constraint does not read the reserved names. The flag service-listener-sets gates the listener-set constraint, and that constraint reads the reserved names. The reserved-label check therefore belongs to service-listener-sets. It also belongs to [Idea 0346: A platform app answers through the https-platform listener in local](0346-a-platform-app-answers-through-the-https-platform-listener-i.md). This idea does not test a reserved label.
