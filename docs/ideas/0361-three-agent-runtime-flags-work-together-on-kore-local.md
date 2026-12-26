---
summary: One recorded run on kore-local shows that the three agent-runtime flags of the sandbox API work together
hypothesis: With agent-runtime.substrate, agent-runtime.caller-tokens and agent-runtime.sandbox-api on, kore-local can start, read and end one agent sandbox
expected-outcome: The start answers 201, the read answers 200 and the end answers 200 on kore-local
measurement: One run on kore-local with a made-up person
safety-pattern: feature-flagged
date: 2026-12-26
issue: https://github.com/corekraft/kore/issues/9289
outcome: confirmed
---

# Idea 0361: The three agent-runtime flags of the sandbox API work together on kore-local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Evidence: one run on kore-local on 2026-12-26, 06:59Z to 07:09Z, at commit 0ca167f490592ff2958b92be0dc6d081e24f54d6
- Recorded: 2026-12-26

On 2026-12-26, 06:59Z to 07:09Z, the three flags agent-runtime.substrate, agent-runtime.caller-tokens and agent-runtime.sandbox-api were on together on kore-local. The run used commit 0ca167f490592ff2958b92be0dc6d081e24f54d6 (local, not pushed), the service image sha256:5f476ebec9beba3eed44d433bb923351ef993e9e9a038a556ecbb0c23c3b4647 and the sandbox image sha256:49c25ddfa9bbc3a6c679a197b87a7b02f42fb3ecd36874226b0e8d30bdd28f3d. The flag agent-runtime.start-waits was off, as on kore-nonprod.

The golden snapshot in use was equal to its record. That check ran after the start, at 06:59Z. The start of one agent sandbox answered 201, and a read of its state answered 200. A suspend call for the marked sandbox answered 422 ACTION_NOT_AVAILABLE, and the state did not change.

The made-up person proof-person opened the terminal of the sandbox. The lead typed a made-up word into it. The end of the sandbox answered 200, and the list of sandboxes was empty. After the end, no local snapshot stayed on the node, and the store held every object of the golden snapshot.

The search for the made-up word after the end is a separate check for the sign-in and is not part of this record.

kore-local is not the same as kore-nonprod. Its egress list holds the GitHub address ranges, and the list of kore-nonprod holds none. Its overlay has its own values for the service, for Agent Substrate and for the image policy, and the commit holds a change of the image trust code that is not on main. The service image and the sandbox image are the same.
