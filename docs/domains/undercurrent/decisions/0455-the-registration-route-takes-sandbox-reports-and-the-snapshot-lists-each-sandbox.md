---
status: accepted
summary: A sandbox report is stored under the subject key `registration/sandbox/<product>/<sandbox>`, and the snapshot lists the newest report of each sandbox behind the flag `undercurrent.cockpit-sandboxes`.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0455: The registration route takes sandbox reports, and the snapshot lists each sandbox

Source: [Undercurrent Cockpit Plan, Owners Register Their Subjects](../../../../infra/plans/24-undercurrent-cockpit.md#step-14-owners-register-their-subjects)

Refines: [The registration key is separate from the hand-posted lanes, and a late report is answered but not stored](0448-the-registration-key-is-separate-from-the-hand-posted-lanes-and-a-late-report-is-answered-but-not-stored.md). It adds a kind of report with its own subject key, and it reads that report into the snapshot.

## Context

An agent sandbox reports its product, its lane, its name, its state and the work item that it holds. The screen needs one row for each sandbox. A registration report already reaches the route with the same token and product rule, so a sandbox report can use that route. Two sandboxes of one product must not replace each other, so the subject key must name the sandbox. A sandbox that has stopped or has been silent for a day must not stay on the screen.

## Decision

With the flag `undercurrent.cockpit-sandboxes` off, the route answers a sandbox report as it answers any report of an unknown kind. With the flag on, the route accepts a sandbox report with the same token and product rule as the other reports. A sandbox report is stored under the subject key `registration/sandbox/<product>/<sandbox>`, so each sandbox has its own subject. The late-report rule of [The registration key is separate from the hand-posted lanes, and a late report is answered but not stored](0448-the-registration-key-is-separate-from-the-hand-posted-lanes-and-a-late-report-is-answered-but-not-stored.md) applies to it unchanged.

With the flag on, the snapshot holds the optional list `sandboxes`, with `total` and `items`. Each item takes the newest report of one sandbox. The list leaves out a sandbox whose newest report says `ended`, and a sandbox with no report for 24 hours. A sandbox is `stale` from 90 minutes with no report. The list holds at most 20 items, newest first, and `total` keeps the true count of the sandboxes that the list would show. The answer first reserves the bytes of the empty `sandboxes` block, then the lanes and the lane subjects fit, and the sandbox items take the bytes that remain, so a nearly full answer can leave out one lane to make room for the empty block.

## Consequences

The lanes and the lane subjects are not changed by a sandbox report. A sandbox that is left out of the list is still stored, so its report stays in the record. The screen shows at most 20 sandboxes, and it says how many it does not show. A sandbox that falls silent turns grey and shows the word "silent". The limits of 24 hours and 90 minutes are the ones that the decision names. Changing either needs a new record.
