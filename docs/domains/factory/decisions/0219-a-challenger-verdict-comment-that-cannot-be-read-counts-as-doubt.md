---
status: accepted
summary: While decision-unreadable-verdict is on and decision-charter-matcher is on, a challenger verdict comment that carries the verdict marker but cannot be read counts as doubt, whatever its digest or writer, and that doubt carries over the briefs a brief supersedes when decision-brief-dedupe is on; a brief kept only by that doubt gets no wait label, so removing the comment frees it; this adds a fourth condition to "A brief still reaches the owner when its tests or a challenger leave the door in doubt" and is off until its flag is activated.
date: 2026-12-05
last-verified: 2026-12-06
---

# ADR 0219: A challenger verdict comment that cannot be read counts as doubt

Source: [`infra/plans/12-self-improving-loop.md` § Purpose](../../../../infra/plans/12-self-improving-loop.md#purpose)

Refines: [A brief still reaches the owner when its tests or a challenger leave the door in doubt](0216-a-brief-still-reaches-the-owner-when-its-tests-or-a-challenger-leave-the-door-in-doubt.md), the three conditions that send a brief to the owner while `decision-charter-matcher` is on

## Context

[A brief still reaches the owner when its tests or a challenger leave the door in doubt](0216-a-brief-still-reaches-the-owner-when-its-tests-or-a-challenger-leave-the-door-in-doubt.md) sends a brief to the owner when a challenger escalates it or says one-way. It counts only verdicts that can be read, and only verdicts on the current brief digest, so a verdict comment that carries the verdict marker and cannot be read is ignored. The posting tool refuses malformed input, so such a comment needs a hand-written or hand-edited body. A brief with such a comment can then take its default on silence, although a challenger tried to speak and was not heard. A superseding brief, under `decision-brief-dedupe`, is routed by the latest readable round of the briefs it supersedes, so that doubt would also be lost at a supersession.

## Decision

While `decision-unreadable-verdict` is on and `decision-charter-matcher` is on, a brief that names no hard limit also goes to the owner when one of its challenger verdict comments carries the verdict marker and cannot be read. A marker counts when it begins a line, after any spaces, quote marks or byte-order mark, and its opener may have no space after `<!--`. The rule ignores the digest and the writer of that comment: an unreadable comment has neither a readable digest nor a readable writer, so it cannot be shown to be current or to come from the author.

While `decision-brief-dedupe` is also on, the unreadable comments of the briefs a brief supersedes count for it as well, whether or not the brief has a readable verdict of its own.

A brief whose only reason for the owner is this doubt is routed one-way with no `decision:one-way-wait` label. Decision default posts its one-way comment, which names the reason, and sets no label for it. Every other one-way route keeps its label as before.

The flag is declared off in the local overlay. With it off, or with `decision-charter-matcher` off, routing is unchanged.

## Consequences

- A brief with an unreadable verdict comment stays with the owner while that comment stands, whether the comment is on the brief or on a brief it supersedes. Editing the brief does not clear it, since the comment cannot be tied to a digest.
- Removing the comment returns the brief. The inbox stops listing it, and the next default run takes the brief's default if it is due and the charter routes it to the advisor; a brief that names no default goes back to the advisor instead. No label was added, so none needs removing. A brief that a hard limit also keeps with the owner gets `decision:one-way-wait` as before, and stays with the owner until the owner answers.
- Any GitHub account can post such a comment, including one inside a code fence or a quote, because this rule checks neither the author nor the place. The inbox lists the brief as one-way with no reason. Once decision default hands it over, its one-way comment names the reason and says to remove the unreadable comment; removing that comment clears the doubt, and an owner answer closes the brief. The rule fails closed, so a stray comment costs one interrupt.
- A line that starts with the verdict marker, and holds no readable verdict, counts as doubt. A marker named in the middle of a sentence does not.
- A comment that parses is read under [A brief still reaches the owner when its tests or a challenger leave the door in doubt](0216-a-brief-still-reaches-the-owner-when-its-tests-or-a-challenger-leave-the-door-in-doubt.md) as before. A verdict on another digest, or with another brief number, counts for nothing for this brief.
- Verdict posting, which records `decision.route-checked`, is an audit and changes no route, so it is unchanged.
- No existing ledger metric shows this rule working. The rework metrics count send-backs, and this route writes no ledger event, only the one-way comment on the issue. Its effect is read from those comments and from the inbox, as the idea that measures it states.
- The flag is activated only after a recorded outcome, as [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) requires for a flag on the loop's router.

## Advisor's note, 2026-12-06

Dated note, 2026-12-06: while marker-known-authors ([A marker counts only from a known account](0220-a-marker-counts-only-from-known-accounts.md)) is on, comments are filtered by author before this rule reads them. So only an unreadable verdict comment from a trusted account counts as doubt. The statements that the rule ignores the writer, and that any GitHub account can post such a comment, hold only while that flag is off.
