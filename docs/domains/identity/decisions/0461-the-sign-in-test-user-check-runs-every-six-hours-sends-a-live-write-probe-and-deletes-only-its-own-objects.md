---
status: accepted
summary: The sign-in test user check runs every six hours beside the Argo CD Sync hook. Only the scheduled run reads the cockpit snapshot and the lane rows. The check sends one live write probe, which must be refused, and deletes only the User and the Secret that its own run made.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0461: The sign-in test user check runs every six hours, sends a live write probe, and deletes only its own objects

Source: [A temporary sign-in user checks the signed-in pages and changes nothing](https://github.com/corekraft/kore/issues/9229)

## Context

The sign-in test user check makes a temporary user. It signs in as that user, reads the signed-in pages, and removes the user.

The chart `signin-test-user` runs the check in two ways. An Argo CD Sync hook runs it at each delivery. A CronJob runs it on a schedule. The flag `signin-test-user-proof` is off in each environment.

## Decision

The chart makes four choices.

1. The CronJob runs every six hours. Its concurrency policy is Forbid.
2. Only the scheduled run reads the cockpit snapshot and the six lane rows. The Sync hook reads neither.
3. The check sends one live write probe. Where a refusal applies, the probe expects HTTP 403.
4. The check deletes only the User and the password Secret that its own run made. It never deletes the objects of another run.

## Reasons

Choice 1. The decision on [A temporary sign-in user checks the signed-in pages and changes nothing](https://github.com/corekraft/kore/issues/9229) of 2026-12-27 sets the schedule at six hours. A check older than 24 hours counts as not checked, so six hours stays inside that limit.

Each run makes a user. Fewer runs make fewer collisions with the Sync hook, which uses the same user name. Fewer runs do not remove that risk. The policy Forbid stops a scheduled run from starting while another runs, because two runs would make and delete the same User.

Choice 2. A rollout proves what it brings. The sign-in works, and the service refuses a write.

Whether the six lanes posted is a different question. Only lane sessions post those rows. So the Sync hook checks the sign-in and the refusal. The scheduled run reads the lane rows.

Choice 3. The run passes when the service refuses the write. The requirement comes from [A temporary sign-in user checks the signed-in pages and changes nothing](https://github.com/corekraft/kore/issues/9229). It states that a write from the session of this user gets a refusal in that run.

Choice 4. [A temporary sign-in user checks the signed-in pages and changes nothing](https://github.com/corekraft/kore/issues/9229) requires that one run makes the user, signs in, reads, and removes the user. It also requires that the cluster holds no User after the run. The check stops when another sign-in check still holds the test User or its password Secret. Then this run deletes nothing.

## Consequences

- The Sync hook ends green when the sign-in and the write refusal pass. A green Sync hook does not prove a lane row.
- A row of 30 minutes or older passes. The run prints the lane as silent, with its age. Only a missing row, or a row that the check cannot read, fails. A green scheduled run does not prove that a lane posts now.
- The reason for the 30-minute limit is in the decision on [A temporary sign-in user checks the signed-in pages and changes nothing](https://github.com/corekraft/kore/issues/9229). Lanes post at least every two hours, so a 30-minute limit would fail a lane that works.
- The schedule on kore-nonprod stays off until the first read there passes. The first read is the Sync hook run of the first delivery with the flag on there. It passes when the Job ends green: the sign-in works, the service refuses the write, and no User of the run stays. A later change in git turns the schedule on.
- The lane rows stay open until one scheduled run ends green on kore-nonprod.
