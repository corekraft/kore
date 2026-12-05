---
status: proposed
summary: While decision-unreadable-verdict is on and decision-charter-matcher is on, a challenger verdict comment that carries the verdict marker but cannot be read counts as doubt, whatever its digest or writer, so its brief routes to the owner; this adds a fourth condition to ADR 0216 and is off until its flag is activated.
date: 2026-12-05
last-verified: 2026-12-05
---

# ADR 0219: A challenger verdict comment that cannot be read counts as doubt

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [ADR 0216](0216-a-brief-still-reaches-the-owner-when-its-tests-or-a-challenger-leave-the-door-in-doubt.md), the three conditions that send a brief to the owner while `decision-charter-matcher` is on

## Context

ADR 0216 sends a brief to the owner when a challenger escalates it or says one-way. It counts only verdicts that can be read, and only verdicts on the current brief digest, so a verdict comment that carries the verdict marker and cannot be read is ignored. The posting tool refuses malformed input, so such a comment needs a hand-written or hand-edited body. A brief with such a comment can then take its default on silence, although a challenger tried to speak and was not heard.

## Decision

While `decision-unreadable-verdict` is on and `decision-charter-matcher` is on, a brief that names no hard limit also goes to the owner when one of its challenger verdict comments carries the verdict marker and cannot be read. The rule ignores the digest and the writer of that comment: an unreadable comment has neither a readable digest nor a readable writer, so it cannot be shown to be current or to come from the author.

The flag is declared off in the local overlay. With it off, or with `decision-charter-matcher` off, routing is unchanged.

## Consequences

- A brief with an unreadable verdict comment stays with the owner until the comment is removed or the owner answers. Editing the brief does not clear it, since the comment cannot be tied to a digest.
- A comment that begins a line with the verdict marker, and holds no readable verdict, also counts as doubt. Such a comment is rare, and the owner sees it in the inbox.
- Verdict posting, which records `decision.route-checked`, is an audit and changes no route, so it is unchanged.
- The flag is activated only after a recorded outcome, as ADR 0215 requires for a flag on the loop's router.
