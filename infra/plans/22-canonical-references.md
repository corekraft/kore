---
status: active
summary: Accepted 2026-12-06 from the owner's grill. Prose names each ADR, plan, idea, issue and pull request by its title, with a link, and numbers live only in data. A check warns first, the harness rewrites what it posts, parallel slices change the old text, and then lint enforces the rule.
last-verified: 2026-12-06
---

# Canonical References Plan

## Purpose

A number tells a reader nothing. A reader who sees `ADR 0204` or `#2947` must search for the thing before the text has a meaning. A name such as "Code and config carry no comments" tells the reader what the thing is.

This plan makes prose name each thing by its title, with a link. Numbers stay only in data that tools read. People and agents can then read any document without other context.

On 2026-12-06, git tracked 554 Markdown files. The text `ADR nnnn` occurred 5,563 times in 749 tracked files. Markdown had about 6,700 `#n` references.

## Decisions

The spec on the parent issue records each decision: [Spec: refer to things by name, not number](https://github.com/corekraft/kore/issues/3645). The owner answered each grill question directly. The rule is in AGENTS.md, from [docs(agents): refer to things by name, not number](https://github.com/corekraft/kore/pull/3643).

In summary:

1. Prose names each thing by its title, with a link. A title link after a number does not make the number acceptable.
2. Numbers live only in data. A GitHub body holds its references in YAML front matter. A commit message holds them in trailers.
3. Each `closes` item holds the keyword, as `"closes #n"`. Writers put each value in quotes.
4. A check warns first and never stops work. The harness rewrites the text that it posts, behind the flag `canonical-references`.
5. An A/B test of 3 days chooses the place of the sender. Arm A puts a sender line first. Arm B puts a `sender` property in the front matter.
6. Parallel slices change the old text to names and links. A reference in a code or config string must earn its place, and the default is to remove it.
7. When no number reference remains, lint enforces the rule.

## Roles

- A Haiku writer does each ticket, unless the ticket names another role.
- The plan lead runs the live proofs and watches the sender test.
- Before the old readers stop, the plan lead checks that no open work has an old line.
- The delivery loop runs `harness flag activate` after a recorded outcome, as AGENTS.md says.

## Steps

Each item is one ticket for one writer. Its Done line is the first check of the ticket. The ticket holds the other checks, the files and the blockers. Items in one step can run in parallel when their blockers are complete.

### Step 1: Rule, check and data

- [ ] **[Record the canonical references rule](https://github.com/corekraft/kore/issues/3689).** Done: The ADR passes `harness ste check`.
- [ ] **[Find number references in a text](https://github.com/corekraft/kore/issues/3688).** Done: A test shows a find for each reference form.
- [ ] **[Give the canonical name and link of a reference](https://github.com/corekraft/kore/issues/3658).** Done: A test shows the name and link for each kind.
- [ ] **[Add the refs check command](https://github.com/corekraft/kore/issues/3660).** Done: A test shows the report and exit code 0.
- [ ] **[Read and write reference data, and prove that GitHub closes from it](https://github.com/corekraft/kore/issues/3687).** Done: A test shows that the module reads each property and writes the same text back.
- [ ] **[Retire the test that requires ADRs by number](https://github.com/corekraft/kore/issues/3759).** Done: The repository has no spec file that requires an ADR by number.

### Step 2: Warnings

- [ ] **[Warn after an edit adds a number reference](https://github.com/corekraft/kore/issues/3661).** Done: A test shows the warning for an edit that adds `ADR 0204`.
- [ ] **[Warn on a number reference in a commit message](https://github.com/corekraft/kore/issues/3662).** Done: A test shows a warning for a number in the subject.
- [ ] **[Warn on a hand GitHub post that has a number reference](https://github.com/corekraft/kore/issues/3663).** Done: A test shows the warning for `gh issue comment` with a number in the body.
- [ ] **[Print the reference count for each domain in CI check](https://github.com/corekraft/kore/issues/3664).** Done: A test shows the count for two domains.

### Step 3: Readers and writers of text

Each reader also reads the old lines until lint enforces. A reader of history reads the old lines permanently.

- [ ] **[Read reference data in the merge queue](https://github.com/corekraft/kore/issues/3665).** Done: A test shows the read from the new front matter form.
- [ ] **[Read reference data in the proof slot reader](https://github.com/corekraft/kore/issues/3666).** Done: A test shows the read from the new front matter form.
- [ ] **[Read reference data in the flow constraint report](https://github.com/corekraft/kore/issues/3667).** Done: A test shows the read from the new front matter form.
- [ ] **[Read reference data in the evidence profile](https://github.com/corekraft/kore/issues/3668).** Done: A test shows the read from the new front matter form.
- [ ] **[Read reference data in lane placement](https://github.com/corekraft/kore/issues/3669).** Done: A test shows the read from the new front matter form.
- [ ] **[Read reference data in the product path audit](https://github.com/corekraft/kore/issues/3670).** Done: A test shows the read from the new front matter form.
- [ ] **[Read the expand step from reference data](https://github.com/corekraft/kore/issues/3671).** Done: A test shows the read from the new front matter form.
- [ ] **[Read the expand proof from reference data](https://github.com/corekraft/kore/issues/3672).** Done: A test shows the read from the new front matter form.
- [ ] **[Read blockers from reference data in triage](https://github.com/corekraft/kore/issues/3673).** Done: A test shows the read from the new front matter form.
- [ ] **[Read the verdict pull request from reference data](https://github.com/corekraft/kore/issues/3674).** Done: A test shows the read from the new front matter form.
- [ ] **[Read the decisions property in approve-all](https://github.com/corekraft/kore/issues/3690).** Done: A test shows the read from the new front matter form.
- [ ] **[Read older inbox versions in approve-all](https://github.com/corekraft/kore/issues/3691).** Done: A test with a scripted GraphQL reply reads the property from an older version.
- [ ] **[Find a delivery pull request by its reference data](https://github.com/corekraft/kore/issues/3675).** Done: A test shows the read from the new front matter form.
- [ ] **[Match a pull request link in the reserved-decision matcher](https://github.com/corekraft/kore/issues/3676).** Done: A question that says merge with a pull request link matches as reserved.
- [ ] **[Read each vision decision from its link](https://github.com/corekraft/kore/issues/3677).** Done: A test shows a badge that has a title link and no number.
- [ ] **[Show names in the owner inbox and keep the numbers in data](https://github.com/corekraft/kore/issues/3678).** Done: A test shows a row with a title link.
- [ ] **[Give each decision brief a short title](https://github.com/corekraft/kore/issues/3679).** Done: A test shows the title from the brief.
- [ ] **[Write a refined ADR by name in adr new](https://github.com/corekraft/kore/issues/3680).** Done: A test shows the `Refines:` line with a title and a relative link.
- [ ] **[Show the new form in the pull request template and the main role definitions](https://github.com/corekraft/kore/issues/3692).** Done: The template shows `refs` and `closes` front matter.
- [ ] **[Show the new form in the other role definitions and the tracker guide](https://github.com/corekraft/kore/issues/3693).** Done: The three definitions ask for names with links.
- [ ] **[Ask writers for reference data in the orchestrator briefs](https://github.com/corekraft/kore/issues/3681).** Done: A test of each brief shows the new instruction.

### Step 4: Posting rewrite

- [ ] **[Move old reference lines into reference data](https://github.com/corekraft/kore/issues/3682).** Done: A test shows each old line as its property.
- [ ] **[Rewrite number references in prose into title links](https://github.com/corekraft/kore/issues/3694).** Done: A test shows each reference kind as a title link.
- [ ] **[Compare a repeat judge post by its numbers](https://github.com/corekraft/kore/issues/3695).** Done: A test shows a link turned back into its number.
- [ ] **[Compare repeat decision and idea posts by their numbers](https://github.com/corekraft/kore/issues/3696).** Done: A test of each check shows no second post or edit after a title change.
- [ ] **[Prepare a post body behind the canonical-references flag](https://github.com/corekraft/kore/issues/3697).** Done: With the flag off, the unit returns its input.
- [ ] **[Rewrite the pr open body behind the flag](https://github.com/corekraft/kore/issues/3698).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the pr evidence body behind the flag](https://github.com/corekraft/kore/issues/3699).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the decision and decision ask posts behind the flag](https://github.com/corekraft/kore/issues/3700).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the decision post posts behind the flag](https://github.com/corekraft/kore/issues/3701).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the decision answer posts behind the flag](https://github.com/corekraft/kore/issues/3702).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the judge approve and challenge posts behind the flag](https://github.com/corekraft/kore/issues/3703).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the send-back and review posts behind the flag](https://github.com/corekraft/kore/issues/3704).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the plan ranking posts behind the flag](https://github.com/corekraft/kore/issues/3705).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the plan resume post behind the flag](https://github.com/corekraft/kore/issues/3706).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the approval posts behind the flag](https://github.com/corekraft/kore/issues/3707).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the guardrail request post behind the flag](https://github.com/corekraft/kore/issues/3708).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the guardrail promote and activate posts behind the flag](https://github.com/corekraft/kore/issues/3709).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the triage, orchestrator and idea posts behind the flag](https://github.com/corekraft/kore/issues/3710).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the brief dedupe and outcome posts behind the flag](https://github.com/corekraft/kore/issues/3711).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the tick, triage comment and revert posts behind the flag](https://github.com/corekraft/kore/issues/3712).** Done: With the flag off, each post equals its input.
- [ ] **[Rewrite the decision page post and its role definition for names](https://github.com/corekraft/kore/issues/3745).** Done: With the flag off, each post equals its input.
- [ ] **[Prove the posting rewrite in a live run](https://github.com/corekraft/kore/issues/3713).** Done: The comment shows title links and front matter.
- [ ] **[Turn on canonical-references](https://github.com/corekraft/kore/issues/3714).** Done: The local overlay has the flag on.

### Step 5: Sender A/B test

- [ ] **[Read both sender forms in the sender module](https://github.com/corekraft/kore/issues/3715).** Done: A test shows the same sender from both forms.
- [ ] **[Read both sender forms in the judge checks](https://github.com/corekraft/kore/issues/3716).** Done: A test of each caller gives the same result for an arm A body and an arm B body.
- [ ] **[Read both sender forms in the decision answers](https://github.com/corekraft/kore/issues/3717).** Done: A test of each caller gives the same result for an arm A body and an arm B body.
- [ ] **[Read both sender forms in the decision briefs and the digest](https://github.com/corekraft/kore/issues/3718).** Done: A test of each caller gives the same result for an arm A body and an arm B body.
- [ ] **[Read both sender forms in the stage ledger](https://github.com/corekraft/kore/issues/3719).** Done: A test of each caller gives the same result for an arm A body and an arm B body.
- [ ] **[Read both sender forms in the other callers](https://github.com/corekraft/kore/issues/3720).** Done: A test of each caller gives the same result for an arm A body and an arm B body.
- [ ] **[Place the sender of a body by its arm](https://github.com/corekraft/kore/issues/3721).** Done: A test shows the exact text of each arm.
- [ ] **[Choose the arm of a body behind a new flag](https://github.com/corekraft/kore/issues/3722).** Done: With the flag off, each body takes arm A.
- [ ] **[Count the sender test posts in each arm](https://github.com/corekraft/kore/issues/3723).** Done: A test shows the count for each arm.
- [ ] **[Count the unread, wrong and owner-looking posts](https://github.com/corekraft/kore/issues/3724).** Done: A test shows one post of each kind with its count.
- [ ] **[Record the sender test idea and its rule](https://github.com/corekraft/kore/issues/3725).** Done: The idea record states the arms, the window of 3 days and the minimum of 340 posts.
- [ ] **[Prove both sender arms in a live run](https://github.com/corekraft/kore/issues/3726).** Done: One comment shows arm A and one shows arm B.
- [ ] **[Turn on the sender test](https://github.com/corekraft/kore/issues/3727).** Done: The local overlay has the flag on.
- [ ] **[Check the sender test window](https://github.com/corekraft/kore/issues/3728).** Done: The posted report shows 3 days or more.
- [ ] **[Name the winner of the sender test](https://github.com/corekraft/kore/issues/3729).** Done: The idea has a recorded outcome with both counts.

### Step 6: Cut-over

The cut-over is the change of the old text to names and links. It has no set list of tickets. `refs check` gives the slices. A document slice has at most 10 files and 40 references. A string slice has at most 6 files and 10 decisions.

The ticket "File the cut-over slices" files one sub-issue for each slice under the container [Spec: cut-over of the old text](https://github.com/corekraft/kore/issues/3730). GitHub allows 100 sub-issues, so more containers follow. The two example tickets below are the templates for the slices.

- [ ] **[Repair anchor links to a changed heading](https://github.com/corekraft/kore/issues/3731).** Done: A test with the sample set shows the repaired link after a heading change.
- [ ] **[Add the refs rewrite command for Markdown files](https://github.com/corekraft/kore/issues/3732).** Done: A test shows each reference kind in a file.
- [ ] **[Rewrite headings and repair their anchors in refs rewrite](https://github.com/corekraft/kore/issues/3749).** Done: A test shows a heading with words and a repaired anchor link in a second file.
- [ ] **[Add line ranges to refs rewrite](https://github.com/corekraft/kore/issues/3755).** Done: A test shows that a line range changes only those lines.
- [ ] **[Give refs check a slice output](https://github.com/corekraft/kore/issues/3733).** Done: A test shows each limit for documents and for strings.
- [ ] **[Check that a kept reference gives its title and path](https://github.com/corekraft/kore/issues/3734).** Done: A path with no title gives a finding.
- [ ] **[Post the start count and the slices of the cut-over](https://github.com/corekraft/kore/issues/3746).** Done: A comment on the parent issue holds the counts, the number of slices and the commit.
- [ ] **[List the cut-over slice issues in a dry run](https://github.com/corekraft/kore/issues/3747).** Done: A test shows one planned issue for each slice, with its title, body and labels.
- [ ] **[File the cut-over slice issues with containers and blocks](https://github.com/corekraft/kore/issues/3756).** Done: A test with scripted GitHub replies shows one issue for each slice.
- [ ] **[Skip filed slices and wait between writes in file-slices](https://github.com/corekraft/kore/issues/3757).** Done: A test shows that a second run makes no second issue.
- [ ] **[File the cut-over slices](https://github.com/corekraft/kore/issues/3748).** Done: Each slice has exactly one sub-issue.
- [ ] **[Cut-over of the documents: the suborg OpenBao access report](https://github.com/corekraft/kore/issues/3735).** Done: The `refs check` command on these files or ranges reports nothing.
- [ ] **[Cut-over of the strings: the Kore resolver](https://github.com/corekraft/kore/issues/3736).** Done: The `refs check` command on these files or ranges reports nothing, also for kept references.
- [ ] **[Record that no number reference remains](https://github.com/corekraft/kore/issues/3737).** Done: The count is zero.

### Step 7: Enforce

- [ ] **[Fail lint on a number reference](https://github.com/corekraft/kore/issues/3683).** Done: A test shows a failure exit code.
- [ ] **[Fail the edit and commit message checks](https://github.com/corekraft/kore/issues/3684).** Done: A test shows that an edit that adds `ADR 0204` fails the hook.
- [ ] **[Report a number reference in ste check](https://github.com/corekraft/kore/issues/3686).** Done: A test shows the finding.
- [ ] **[Stop old line reading in the merge queue](https://github.com/corekraft/kore/issues/3738).** Done: The ticket holds the record of the plan lead that no open work has an old line.
- [ ] **[Stop old line reading in the proof slot and flow readers](https://github.com/corekraft/kore/issues/3739).** Done: The ticket holds the record of the plan lead that no open work has an old line.
- [ ] **[Stop old line reading in the evidence profile](https://github.com/corekraft/kore/issues/3740).** Done: The ticket holds the record of the plan lead that no open work has an old line.
- [ ] **[Stop old line reading in lane placement and the product audit](https://github.com/corekraft/kore/issues/3741).** Done: The ticket holds the record of the plan lead that no open work has an old line.
- [ ] **[Stop old line reading in the judge expand checks](https://github.com/corekraft/kore/issues/3742).** Done: The ticket holds the record of the plan lead that no open work has an old line.
- [ ] **[Stop old line reading in triage and approve-all](https://github.com/corekraft/kore/issues/3743).** Done: The ticket holds the record of the plan lead that no open work has an old line.
- [ ] **[Stop old line reading in the delivery search](https://github.com/corekraft/kore/issues/3744).** Done: The ticket holds the record of the plan lead that no open work has an old line.

## Next

Close the plan when lint enforces the rule and the sender test has a winner.
