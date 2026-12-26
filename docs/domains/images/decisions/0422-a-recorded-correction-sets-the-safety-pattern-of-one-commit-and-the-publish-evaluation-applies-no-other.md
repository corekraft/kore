---
status: accepted
summary: The publish evaluation applies one recorded correction, for one full commit sha, its wrong safety pattern and its right safety pattern, with a ticket. No commit, app file, flag or environment variable can make a correction, and a correction skips no rule.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0422: A recorded correction sets the safety pattern of one commit, and the publish evaluation applies no other

Accepted by the owner on 2026-12-26.

Source: [kore: the pull request check does not judge a new application flag against its safety pattern](https://github.com/corekraft/kore/issues/9275)

## Context

Commit [4f7efd2](https://github.com/corekraft/kore/commit/4f7efd2d61038ea135003b6fe5120ad3eabd7430) is on main. Its trailer names the safety pattern branch-by-abstraction, and it adds the flag `agent-runtime.credential-filter`. The publish evaluation refuses a new flag under any safety pattern but feature-flagged. A failed evaluation stops the publish before any signature, so every publish of the range that holds the commit fails. The commit stays in the range until a publish succeeds. [App images are trusted by the platform workflow's identity and three attestations](0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md) describes the eval result that a signed image carries.

The rule is right. The commit's trailer is wrong for its change, and the commit cannot be rewritten on main.

## Decision

The publish evaluation holds one list of corrections, beside the safety-pattern rule in source. An entry names:

- the full 40 lower-case hex sha of one commit,
- the wrong pattern, which must be the commit's own trailer,
- the right pattern, which must be an accepted pattern and differ from the wrong one,
- the ticket that records the correction.

1. A correction applies only when a commit has that exact sha and its trailer is the wrong pattern. Any other commit is judged by its own trailer.
2. The right pattern goes through every rule for that commit. A correction is never a skip.
3. The list fails closed. A short or repeated sha, a right pattern that is not accepted, a wrong pattern equal to the right one, or an empty ticket fails the evaluation and names the entry.
4. The sha must name a commit of this repository. A spec checks it against the history.
5. The eval report names each correction it used: the commit, the wrong pattern, the right pattern and the ticket.
6. No commit trailer, app file, flag or environment variable can make a correction.

## Why one recorded door

A general correction would let an app commit choose its own pattern. The rule would then judge only what the app declares. One entry, for one commit, in the platform's own source, keeps the rule whole and leaves a record of each use.

## Other ways considered

- Rewrite the trailer on main. Main does not accept a rewrite of a published commit.
- Revert the commit and land it again. That removes the credential filter and its sandbox change, and adds churn.
- Let the commit or an app file name its correction. An app could then correct itself, which this record refuses.
- Skip the rule for the commit. A skip removes checks that the commit still needs.

## Consequences

- The entry is inert once a publish that holds the commit succeeds, because the commit then leaves the range. A later change may remove the entry.
- The owner approved this on 2026-12-26. kore-nonprod trusts the signer of the corrected evaluation; prod does not. The change to the image trust lists records it.
- The next change moves the pin of the agent-runtime image workflow to this version and adds its signer identity for kore-nonprod only. Prod does not trust it.
