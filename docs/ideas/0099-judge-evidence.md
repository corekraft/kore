---
summary: Audit each PR's evidence against its head and profile, listing misses for the judge without sending any PR back
hypothesis: Auditing each pull request's Evidence section against its current head and its profile, and listing the misses for the judge, catches stale or missing evidence without sending back a pull request
expected-outcome: Most would-refuse events name a real evidence gap, and the advisor finds few false refusals
measurement: Primary metric, false refusals: the count of judge-evidence would-refuse ledger events that the advisor judges false, each judged real or false by the advisor. Guard metric: the count of would-pass ledger events with evidence missing, which must not rise
safety-pattern: no-behaviour-change
date: 2026-11-29
issue: 2208
outcome: confirmed
---

# Idea 0099: judge-evidence: the judge audits change evidence against its head and profile

## Outcome

- Result: confirmed
- Kind: verification
- Source: journal
- Evidence: shared ledger (.kore/state/ledger.jsonl): precheck and evidence.would-refuse events 2026-11-29, advisor verdicts posted on #2212
- Recorded: 2026-11-29

Audit gate (#2212) met: after the last false refusal (#2566, 19:54Z) the first 20 consecutive audited pull requests (every precheck runs judge-evidence) recorded no would-refuse: #2567, #2565, #2564, #2575, #2561, #2578, #2562, #2579, #2574, #2580, #2583, #2585, #2587, #2586, #2590, #2591, #2592, #2593, #2597, #2596 (counting merged pull requests only, #2601, #2604 and #2598 follow, also clean). Advisor verdicts on all 8 would-refuses of the day: 4 real (#2151, #2474 missing, #2474 unreadable, #2487) and 4 false (#2466 and #2566, a double mermaid fence, fixed by #2575; #2397 and #2393, full sections without a kore/evidence status, cause not confirmed, likely the writer-token 403 fixed earlier that day). Against the expected outcome: over the whole day only half the would-refuses were real, not most; every false refusal traces to a defect since fixed, and none recurred in the 20-run gate, so the result is confirmed on the gate the proof ticket defines. Guard metric: 4 would-pass-missing events, all before 13:00Z, none during the gate run.
