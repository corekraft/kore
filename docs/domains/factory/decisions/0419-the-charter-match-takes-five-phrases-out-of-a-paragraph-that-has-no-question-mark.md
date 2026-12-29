---
status: accepted
summary: Refines "The delivery loop improves itself inside an owner charter": before the charter and spend patterns match, the charter match takes five named phrases out of each paragraph that has no question mark, and the patterns stay as they were.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0419: The charter match takes five named phrases out of a paragraph that has no question mark

Refines: [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)

## Status

Accepted on 2026-12-26. Owner-main and lanes-lead agreed this design.

## Context

The charter match of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) refuses every text that has the words hold all in it. On 2026-12-18 it refused a flag-service design question that uses those words to describe a restore. That question changes no charter and spends no money. A request that says it asks for no paid service also met the spend pattern, on the word paid. The owner allowed one narrowing: a fixed list of phrases that the match takes out. The owner-main decision on the flag-service question is on [Add the restore call to the flag service](https://github.com/corekraft/kore/issues/6090).

## Decision

The charter match takes phrases out of the text before its patterns read it. The patterns of the two hard limits do not change.

A phrase counts only when:

1. It stands as whole words, with the same letters and capitals.
2. The code replaces each place of the phrase one time with a space, in one pass.
3. It is taken out only of a paragraph that has no question mark. A paragraph with a question mark keeps all its words.
4. The match reads all the rest of the paragraph after the phrase is taken out.

A paragraph is the text between empty lines. An empty line has only spaces, tabs or carriage returns. A list item or a quoted line does not end a paragraph.

The phrases are:

- `asks for no paid service`
- `while hold all stands`
- `Under hold all,`
- `when hold all began`
- `start time of hold all`

The narrowing that the owner allowed is this list of phrases. A new phrase needs a recorded yes of the owner. The owner approved the fix on [Fix the ADR 0215 charter word match that refused a flag-service design question](https://github.com/corekraft/kore/issues/6571) ([comment of 2026-12-25](https://github.com/corekraft/kore/issues/6571#issuecomment-8077900214)). The owner then approved exactly these five phrases, as [the comment of owner-main of 2026-12-26](https://github.com/corekraft/kore/issues/6571#issuecomment-8080243753) records.

A paragraph that has hold all and a question mark is always refused. The match names it as the spend limit when a spend pattern also matches, and as the charter limit otherwise. A question field is a question: when it has no question mark at all, the match takes no phrase out of it. The recommendation and the Options section are statements, and the match reads each one apart from the question. owner-main decided on 2026-12-26 that the change has no flag of its own: it takes effect on merge where `decision-charter-matcher` is on, and `git revert` restores the match of main. The yes is in [the comment of owner-main of 2026-12-26](https://github.com/corekraft/kore/issues/6571#issuecomment-8081202152).

## Consequences

- A paragraph that has hold all and a question mark goes to the owner, as before.
- A paragraph that has no question mark loses a listed phrase before the match. "It asks for no paid service, so we buy one." still refuses as spend, because the word buy remains.
- A paragraph that has a question mark keeps every word and is matched as written.
- Rule 1 of the charter in [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) still holds. Only the owner narrows a match pattern. The phrase list is the owner's narrowing, and this record is its only source.
