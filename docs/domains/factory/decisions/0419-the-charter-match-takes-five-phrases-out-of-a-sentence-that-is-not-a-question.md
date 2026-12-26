---
status: accepted
summary: Refines "The delivery loop improves itself inside an owner charter": before the charter and spend patterns match, the charter match takes five named phrases out of each sentence that is not a question, and the patterns stay as they were.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0419: The charter match takes five named phrases out of a sentence that is not a question

Refines: [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)

## Status

Accepted on 2026-12-26. Owner-main and lanes-lead agreed this design.

## Context

The charter match of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) refuses every text that has the words hold all in it. On 2026-12-18 it refused a flag-service design question that uses those words to describe a restore. That question changes no charter and spends no money. A request that says it asks for no paid service also met the spend pattern, on the word paid. The owner allowed one narrowing: a fixed list of phrases that the match takes out. The owner-main decision on the flag-service question is on [Add the restore call to the flag service](https://github.com/corekraft/kore/issues/6090).

## Decision

The charter match takes phrases out of the text before its patterns read it. The patterns of the two hard limits do not change. Case 1 is the charter limit, and case 2 is the spend limit.

A phrase counts only when:

1. It stands as whole words, with the same letters and capitals.
2. The code replaces each place of the phrase one time with a space, in one pass.
3. It is taken out only of a sentence that is not a question. A sentence with a question mark keeps all its words.
4. The match reads all the rest of the sentence after the phrase is taken out.

A sentence ends at ".", "!" or "?" before white space and a capital letter. A line break alone does not end a sentence. A period does not end a sentence after a capital word of one to three letters, or after `e.g.`, `i.e.`, `vs.`, `cf.` or `etc.`

The phrases are:

- `asks for no paid service`
- `while hold all stands`
- `Under hold all,`
- `when hold all began`
- `start time of hold all`

The narrowing that the owner allowed is this list of phrases. A new phrase needs a recorded yes of the owner or of owner-main.

A question about hold all counts as case 1 and is always refused.

## Consequences

- A question that has hold all in it goes to the owner, as before.
- A sentence that is not a question loses a listed phrase before the match. "It asks for no paid service, so we buy one." still refuses as spend, because the word buy remains.
- A question that has a listed phrase in it keeps every word and is matched as written.
- Rule 1 of the charter in [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) still holds. Only the owner narrows a match pattern. The phrase list is the owner's narrowing, and this record is its only source.
