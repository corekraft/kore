---
summary: Stop unquoted-glob reading quoted jq and grep patterns as zsh globs
hypothesis: If unquoted-glob skips text inside single or double quotes, it stops blocking jq and grep regexes such as test("^(...)") and named groups, and still blocks a bare glob that matches no path.
expected-outcome: unquoted-glob blocks no command whose glob characters are all inside quotes; it blocked 19 such commands from 2026-11-18 to 2026-12-12.
measurement: Count unquoted-glob blocks in retro-scan --strict before and after the flag turns on, and read each block left for quoted glob characters.
safety-pattern: feature-flagged
date: 2026-12-12
kind: harness
hypothesis-metric: friction.total
hypothesis-direction: down
hypothesis-window: 14d
issue: https://github.com/corekraft/kore/issues/4943
---

# Idea 0224: Stop unquoted-glob reading quoted jq and grep patterns as zsh globs
