---
summary: Audit each PR's evidence against its head and profile, listing misses for the judge without sending any PR back
hypothesis: Auditing each pull request's Evidence section against its current head and its profile, and listing the misses for the judge, catches stale or missing evidence without sending back a pull request
expected-outcome: Most would-refuse events name a real evidence gap, and the advisor finds few false refusals
measurement: Primary metric, false refusals: the count of judge-evidence would-refuse ledger events that the advisor judges false, each judged real or false by the advisor. Guard metric: the count of would-pass ledger events with evidence missing, which must not rise
safety-pattern: no-behaviour-change
date: 2026-11-29
issue: 2208
---

# Idea 0099: judge-evidence: the judge audits change evidence against its head and profile
