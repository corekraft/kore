---
summary: The platform hostname ownership constraint audits a reserved label in local
hypothesis: With platform-hostname-ownership on in local, the constraint kore-hostname-ownership audits in dryrun mode and reports a Service claim that uses a reserved label as a violation, without refusing the apply.
expected-outcome: The audit result of kore-hostname-ownership lists exactly one violation, and it names the reserved label; the apply of the Service claim is not refused.
measurement: Live check in local: apply a Service claim that uses a reserved label, then read the audit result of the constraint kore-hostname-ownership, which runs in dryrun mode, and count its violations.
safety-pattern: dark-launched
date: 2026-12-18
issue: https://github.com/corekraft/kore/issues/6748
---

# Idea 0345: The platform hostname ownership constraint flags a reserved label in local
