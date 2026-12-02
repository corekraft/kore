---
summary: The judge reads the Evidence section's run, diagram, tests and proof and sends back a PR whose evidence does not prove the change
hypothesis: The precheck checks only that the Evidence section exists for the current head and profile; if the judge also checks that each run, the diagram, each named test and the proof actually show the change, PRs with evidence that proves nothing stop merging.
expected-outcome: Fewer merged PRs whose Proof part proves nothing: a test that fails to load at the merge base, a test that does not touch the changed code, or a diagram of something other than the diff; the judge sends these back as missing-proof.
measurement: Sample merged PRs for 14 days before and after: share whose Evidence proves the change, judged by hand or by a reader pane; judge send-backs in category missing-proof.
safety-pattern: feature-flagged
date: 2026-12-02
issue: https://github.com/corekraft/kore/issues/3039
---

# Idea 0109: The judge checks that a PR's evidence is valid, not only present
