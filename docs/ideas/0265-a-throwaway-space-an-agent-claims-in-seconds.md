---
summary: One Kore API call gives an agent a throwaway suborg from a warm pool, with read-only egress, that expires unless a person claims it
hypothesis: One Kore API call gives an agent a throwaway suborg from a warm pool. It has read-only egress by default, and it expires unless a person claims it. Then an idea runs with no setup and leaves nothing behind.
expected-outcome: An agent deploys in a throwaway suborg soon after the call, and no resource stays after expiry.
measurement: Record the time from the call to the first deploy. Count the resources that stay after expiry.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5489
---

# Idea 0265: A throwaway space that an agent claims in seconds

## Context

Lane: kore-api-lead. Self-service suborgs come after Undercurrent. This idea adds a short-lived suborg for an agent.
