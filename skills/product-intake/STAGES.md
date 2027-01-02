# The stages of product intake

Work through seven stages in order. Stages 1, 2, 4, 5 and 6 end at a **gate**: a decision that only the user can make. Stop at each gate and wait for the answer. Stage 3 ends at a check that you make yourself.

Call the Skill tool for `grilling` and `domain-modeling` now. They control the rounds of questions and the documents in every stage. This skill adds the order of the stages and the rules below. Where a called skill disagrees with this skill, this skill wins.

## Rules for every stage

- **One plan file.** Keep one plan file outside the main checkout. Its first lines give the current stage and the full path of this skill. After each answer, update it before you ask the next question. After a context summary, read this skill and the plan file again before you act. When stage 5 puts the plan into the repository, that copy becomes the one plan file.
- **The message stands alone.** Put the problem, the findings and every question in the message itself. The user may not open the plan file.
- **Only a clear answer passes a gate.** A go-ahead that answers no question, such as "start the plan", is not a yes to the open questions. If an answer is unclear or cut off, say how you read it and ask that one question again. Messages from helpers can land in the middle of an answer.
  - After such a go-ahead, say that the questions are still open. Show the problem and each question again in the message.
  - If you do not have that text, read the plan file. If the plan file does not have it, show the same parts and mark each gap.
- **Say what changed.** After each round, state what the answers changed. If you were wrong earlier, name the error and correct it.
- **Helpers run through `hc`.** Where a called skill says "sub-agent" or "background agent", start an `hc` terminal and not the Agent tool. Call the `hc` skill first.
  - Tell the user the model of each helper. Split the work so that Haiku can finish each part in a few turns. Run at most three helpers of the intake at once.
  - Give each helper one short brief, one output file and the exact commands it may run. When two helpers build parts of one thing, write the contract between the parts first.
  - If a helper stops at a permission prompt, decline it. Then give the helper the data as a file, or name the allowed tool.
  - Check each result yourself, then close the helper.
- **Plain language.** Call the Skill tool for `asd-ste100`. Write the plan, the research note, the glossary entries, the spec, the tickets and the briefs by its strict rules. Where the repository has a checker, run it on each text before you show the text. In kore, that is `node skills/bin/harness.mjs ste check < <file>`. Report each finding that you cannot remove.
- **Work in a worktree.** Create it before the first change to a file of the repository. Do not change the main checkout. Nothing goes to GitHub before the user asks for it.

## 1. Ask and problem

Read the code, the domain documents and the open issues first. Then write two parts in your own words:

- **The ask:** what the user wants to get, what is in scope and what is not.
- **The problem:** who has it, what happens today and what must become true.

If the name of the product has more than one meaning in the repository, list the meanings. In this round, ask only whether your understanding of both parts is right and which meaning the user intends. Each other question depends on that answer and belongs to stage 2. Do not put such a question inside one of these two. An example is "If it is the second meaning, do you want X or Y?". Offer no solution yet.

**Gate:** the user says that your understanding of the ask and the problem is right. If the user changes one of them, write both again from their words and repeat this stage. Check again only the code that the correction affects.

## 2. Shape

Grill in rounds until the frontier is empty. Build the tree from this request. Then use this list to find a missing branch, and skip each item that the request does not have:

- the owner domain, and who reads or uses the result
- the source of truth, and which inputs have trust
- who can do each action: the user, an agent for the user, an outsider
- the default behavior, and who can override it
- what becomes final, and when

When the user asks you to reason about a question, compare the options and their costs before you ask again. List each accepted decision that the request would replace.

You may recommend an answer to a question about scope or behavior. Hold the recommendation of a solution until stage 4.

**Gate:** the frontier is empty, and the user confirms the list of settled answers that you show.

## 3. Research

Call the `research` skill. Give each helper one narrow question. Use a larger model only for a part that you cannot split, and tell the user why. Check each finding that affects a settled answer against its source.

Tell the user which settled answers the research breaks, and what cannot work today.

**Done when:** one research note answers each open question, and it marks each fact that nobody verified.

## 4. Prototype and recommendation

Call the `prototype` skill and pick its branch. For a question about behavior or state, build one page that the user can open and use. For a question about a screen, use its UI branch. In both cases, the prototype does this:

- It uses real data of the project and writes to nothing outside itself.
- It lets the user compare the candidate solutions.
- It has numbered walkthroughs, one for each behavior that the user decided.

Run each walkthrough yourself before you send the prototype. Use a browser at desktop and phone width for a page. Repair what fails. If you cannot run it, say so and do not call it tested.

In the same message, give two or three solutions, your recommendation, its cost and what the prototype does not show. End with this question: "Is this the product you want?"

**Gate:** the user says yes to that question. If the user is not satisfied, find the wrong assumption, change the design and build the next prototype. Approval of one part, such as storage, is not approval of the product.

Look for the correction in the message of the user first. If it is there, name your wrong assumption, say how the design changes and build the next prototype without another question. Ask what is wrong only if the message does not say it. Put a smaller open point into the prototype as a choice to compare. Then ask the question of this gate again.

After the yes, keep the prototype on a local throwaway branch and name that branch in the plan. The slices change the real code later.

## 5. Breakdown

Read [@./SLICES.md](./SLICES.md) now, also if you read it earlier. Call the Skill tool for `writing-for-agents`. Cut the plan into slices that obey both, with the parallel work first. Show the streams, the longest chain and what can start at once. Say how each slice will start, and what starts the next one. Name the capability that the goal completes.

Before you ask for the lock, compare the documents with each settled answer and complete them:

- each new and changed term, in the glossary of the domain
- each new and changed capability, in the capability list of the domain (in kore, `docs/domains/<slug>/CAPABILITIES.md`)
- the plan and the research note, in the folders that the repository uses
- a first slice that records each accepted decision that the request replaces, if there is one (in kore, that slice uses the `write-adr` skill)

Find the replaced decisions in the decision records of the repository. In the message about the lock, name each one by its title and say what replaces it. If the plan replaces none, say so. Do this also when the lock must wait for the documents.

**Gate:** the user locks the plan.

## 6. Pull request, spec and tickets

1. When the user asks for the pull request, check the text for private data and run the document checks. Open it as a draft, in the way that the repository opens pull requests. If a decision record must land first, say so. Report the checks of the pull request when they finish.
2. Ask the user to type `/to-spec`. Only the user can start it. The kore checker reads a numbered line as an instruction, so keep each user story at 20 words or fewer. In the result, list each value that you filled in and the user did not decide.
3. Ask the user to type `/to-tickets`. Read [@./SLICES.md](./SLICES.md) again before you draft. Make one ticket for each slice of the locked plan. Publish no ticket with `ready-for-agent`. Show the groups, the blockers and the overlap with open tickets, and ask about size, blockers and labels.
4. After approval, publish two tickets and check them on GitHub. Then publish the others as one background task, with a pause between calls to stay below the rate limit. Make the task safe to run again:
   - Write the number of each ticket to a record file as soon as the ticket exists.
   - Before each create, look in the record and in the sub-issues of the spec for the same title. If the ticket exists, record it and do not create it.
   - After a stop, run the same task again. It creates only the missing tickets, blockers and labels.
5. Compare GitHub with your blocker graph. Each ticket must be there once, with its blockers and labels.
6. Put the ticket links and the changes from the spec into the plan and the pull request. Copy each ticket number from the published list, not from memory.

**Gate:** the user says "start". Another order, such as "land the pr", is that order alone. Do it by the merge rules of the repository and stay in this stage.

## 7. Start

Start the slices in the way that the locked plan names. If the plan names no way, ask before you start one.

Add `ready-for-agent` to the tickets with no open blocker, with the decision record first. Tell the user what adds the label to the other tickets when their blockers close. If nothing does, say so and ask who does it.

**Done when:** each ticket with no open blocker has the label. The user has the links of the spec, the plan and those tickets.
