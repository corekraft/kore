---
summary: evidence-on-actions works in local (live run)
hypothesis: With evidence-on-actions on in local, harness pr evidence on a host starts the evidence workflow on GitHub Actions and writes the same Evidence section and kore/evidence status as a local run, so the host runs no evidence checkout.
expected-outcome: A dispatch of the evidence workflow on an open pull request writes the same Head, Run, Diagram and Proof parts and a kore/evidence success status as the local run with the same arguments.
measurement: Dispatch evidence.yml from main on an open pull request with the arguments of its local run, then compare the Evidence section and the kore/evidence status.
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4159
---

# Idea 0190: evidence-on-actions works in local (live run)
