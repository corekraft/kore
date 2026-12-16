---
summary: Retros run before transcripts expire
hypothesis: Transcripts are deleted after 30 days, so this retro lost its first two days; a retro every 14 days, or a longer retention, keeps the whole window.
expected-outcome: retro due fires at 14 days, and the first transcript in each retro window is on or before the last retro date.
measurement: Retro proposals dropped in the flow report over 14 days, and the gap between the retro since date and the first scanned session.
safety-pattern: no-behaviour-change
date: 2026-12-16
kind: harness
hypothesis-metric: retroProposalsDropped
hypothesis-direction: down
hypothesis-window: 14d
---

# Idea 0337: Retros run before transcripts expire
