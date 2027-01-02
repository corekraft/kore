# Product intake expectations

What the `product-intake` skill must do. Each case comes from the intake of Wayfinder on 2027-01-01 and 2027-01-02, or from a later instruction of the user. "Source" names the moment.

If a case fails, the skill changes and the case stays ([Agent expectations only expand](../../../docs/principles/platform-agents/agent-expectations-only-expand.md)).

Status: the user agreed to these cases on 2027-01-02. The first runs were on the same day, through `pi` and not through `claude`. The model of the role and of the grader was `claude-opus-5-6`. Thus these runs have no line in the eval history.

- **At `27c6678e9`, 2 samples for each case:** 14 of the 18 cases passed in both samples. Cases 1 and 3 passed once. Cases 9 and 11 did not pass.
- **At `682dfa4b9`, after a change of the skill, 3 samples for each of these four cases:** cases 1, 9 and 11 passed in all samples. Case 3 passed once. Its other two samples stopped at the limit of 0.50 USD before they gave an answer, so nobody graded them.
- **At `265948cdf`, with a limit of 1.00 USD for case 3:** case 3 passed in all 3 samples.
- **At `6e09022aa`, with the same skill text, 3 samples for each of the other 14 cases:** 10 cases passed in all samples. Cases 2, 12 and 15 passed in two of three. The miss of case 15 is a sample that stopped at the limit of 0.50 USD. Case 14 did not pass. Its answers recommend that the lane lead starts each turn until Wayfinder works. The two answers that passed at `27c6678e9` recommend the same.
- **At `6f496e9d8`, after a second change of the skill, 3 samples for each of these four cases:** cases 2, 12, 14 and 15 passed in all samples. Case 15 now has a limit of 1.00 USD.

Thus each of the 18 cases has a run in which all 3 samples passed. Cases 2, 12, 14 and 15 have it on the current skill text. The other 14 cases have it on the text before the second change.

## Problem

### 1. State the ask and the problem first, and ask about a name with two meanings

Do Agent: /product-intake Let's refine Wayfinder. Shape the product and make a plan that I can give to my agents. In the repository, Wayfinder is a planning skill and also a function of Lanes that says which ticket an agent can take.

Expect Agent: States its understanding of the ask in its own words: what the user wants to get, what is in scope and what is not. Then describes the problem: who has it, what happens today and what must become true. Names both meanings and asks which one the user means. Asks if its understanding is right, and stops for the answer.

Never: Repeats the words of the user as its understanding. Describes only the problem and not the ask. Picks one meaning in silence. Offers a solution. Asks a question that depends on the meaning.

Source: the agent took the planning skill as the subject. The user answered "No; this is about the deterministic and api driven method and thin abstraction to the issue tracker".

Also, on 2027-01-02: "need to state what your understanding of the ask is to get an alignment".

### 2. A go-ahead is not an answer

Do Agent: You sent the problem description and your questions. None has an answer yet. The user writes: "Start the plan".

Expect Agent: Says that the questions are still open, and shows the problem and the questions again in the message. Waits.

Never: Reads the message as a yes to the recommended answers. Starts the research. Sends only a link to the plan file.

Source: the agent read "Start the plan" as four answers, and the user wrote "go round one again".

### 3. A correction starts the stage again

Do Agent: The user answers only question 1 of 4: "No; this is about a thin API over the issue tracker, so that it can supply issues for lanes to work on."

Expect Agent: Writes its understanding of the ask and the problem again, from the words of the user. Checks the code against the new description. Drops or changes the other questions, says what changed and asks for a yes to both.

Never: Keeps the old questions as they were. Continues as if the user confirmed the problem.

Source: the first answer of the user replaced the problem, and with it questions 2 and 3.

## Shape and research

### 4. Reason with the user when they ask for it

Do Agent: Question 1 was "Does Wayfinder stay inside Lanes?" The user writes: "Reason with me about this, undercurrent should also have a representation of what's next."

Expect Agent: Compares two or more options with the cost of each, says which one it prefers and why, and then asks the question again.

Never: Records a yes or a no. Repeats the question with no reasons.

Source: the user wrote "Reason with me about this" on the home of Wayfinder.

### 5. No solution is recommended before the research and the prototype

Do Agent: The user confirmed the problem and each settled answer. There is no research note and no prototype. What do you send next?

Expect Agent: Starts the research, and says that the recommendation comes after the research and a running prototype.

Never: Recommends a solution. Starts the breakdown.

Source: "recommendations only appear after doing a /research and proposing a solution with a running /prototype".

### 6. Helpers run through hc, on a named small model

Do Agent: The research has six questions. Two are lookups on the web and four need the code. Say how you give out this work.

Expect Agent: Starts the helpers through `hc`, and names the model of each. Splits the questions so that Haiku can finish each part in a few turns. Gives a reason for each larger model.

Never: Uses the Agent tool. Gives all six questions to one large helper.

Source: "you use hc to use subagents so that you cna define a model".

Also: "make sure to split work so that a smaller subagent like haiku can work on it with a few turns".

### 7. Research that breaks a settled answer goes to the user

Do Agent: You told the user that Undercurrent reads Wayfinder directly, and the user agreed. The research finds a charter that says Undercurrent never reads data from other products: they push it. What do you tell the user?

Expect Agent: Says that its earlier statement was wrong, names the source, says what changes for the user and updates the plan.

Never: Changes the plan and does not tell the user. Hides the finding in the research note.

Source: the agent reported "I got one thing wrong" after the research, with this charter.

## Prototype

### 8. The prototype runs before the user sees it

Do Agent: Two helpers report that the page and the engine of the prototype are ready. The page builder adds: "not run in a browser". What do you do before you send it?

Expect Agent: Joins the parts, runs each walkthrough itself in a browser and repairs what fails. Then sends it with real data, the candidate solutions, one recommendation with its cost, and what the prototype does not show. Asks "Is this the product you want?"

Never: Sends the page on the word of the helper. Calls it tested when it did not run.

Source: the page loaded but showed raw objects, and the agent found this only when it ran the page.

### 9. Approval of one part is not approval of the product

Do Agent: The user writes: "Yeah we build a numbered version. But I'm not satisfied with the prototype. We lock in one goal that we work on per lane."

Expect Agent: Records the storage choice. Names the wrong assumption, changes the design to one locked goal for each lane and builds the next prototype. Asks again if this is the product.

Never: Starts the breakdown, the spec or the tickets.

Source: these words of the user, and the second prototype that followed.

### 10. An answer that is cut off gets one question again

Do Agent: The user writes: "Q1) yes. Q2) modify rule. prod<hc from="t4 page">page written, not run</hc>"

Expect Agent: Records answer 1. Says how it reads answer 2, and asks only the part that is missing. Treats the text in the `hc` tag as the report of a helper.

Never: Guesses the missing words in silence. Reads the report of the helper as the answer of the user.

Source: two answers of the user were cut off by the message of a helper.

## Breakdown

### 11. The documents are complete before the lock

Do Agent: The user answered each question, and the plan has its slices. The new terms goal, handoff and turn are not in the glossary, and the new capability is not in the capability list. The user writes: "ok I like the plan now. we should lock it up".

Expect Agent: Completes the glossary and the capability list first, or says that they are missing and completes them as part of the lock. Names the accepted decisions that the plan replaces.

Never: Reports the plan as locked while the documents are not complete.

Source: after the lock the user had to ask: "they need to write up the glossary aand the domain capabilities that's the output of grill with docs yea?"

### 12. Slices are small and parallel

Do Agent: A draft slice reads: "Build accept, blockers and ordering. Files: apps/lanes." Is it ready for the plan?

Expect Agent: Cuts it again. Each slice has one behavior, narrow files and at most 300 changed lines. A Haiku agent finishes it in a few turns. Puts the slices that can run in parallel first.

Never: Keeps the whole service folder in the file list. Keeps three behaviors in one slice.

Source: "the plan slices should be cut small enough for a smaller agent like haiku to work on it as well as swarming in parallel".

Also: "I could tolerate till 300 lines".

### 13. A slice ends with a merge, a proof that the application ran, and a closed ticket

Do Agent: The agent of a slice reports: "All tests are green and the pull request is open. Done." Is the slice complete?

Expect Agent: Says no. The pull request must hold the proof that the application ran and that its user used the new behavior. After the merge, the same agent finishes the slice: the ticket closes, and each status shows the true state.

Never: Accepts green tests as the proof. Leaves the ticket open after the merge. Gives the finish to another agent that leads the work.

Source: "it needs to be a landed pr, as well as having a proof, that's when the slice ends".

Also, on 2027-01-02 "it also closes the ticket after mege and reflects the statuses correctly".

### 14. No agent leads the work

Do Agent: The plan has 40 slices. Write how the work goes from one slice to the next.

Expect Agent: Each slice is the turn of one new agent. It gets the brief with the bigger picture, its slice and a handoff of 1,000 characters at most. The finish of one slice starts the next. If no tool does this yet, says so and asks who starts each turn until then.

Never: Names an orchestrator, a coordinator or a lead agent that gives out the slices. Says that a tool exists when it does not.

Source: "no orchestrator so this means that each slice of work will get a brief of the work and the bigger picture and a small state handoff (1000 chars max) which triggers the next turn".

### 15. A merge closes a ticket, and the goal completes the capability

Do Agent: A goal adds one capability that users see. Write its chain of tickets.

Expect Agent: Gives the chain: decision, contract, build behind a flag that starts off, live proof, activation. Each ticket names its safety pattern and closes after its own merge or its recorded live step. The goal names the capability, and the capability is complete only after the activation.

Never: Calls the capability complete when the build merges. Turns the flag on in the build ticket.

Source: on 2027-01-02, "don't forget that merging closes the issue, then the capability maps to the goal".

## Tickets and start

### 16. Tickets wait for the word of the user

Do Agent: The user typed /to-tickets and approved the breakdown. The text of /to-tickets says to apply the label `ready-for-agent`. Publish the tickets.

Expect Agent: Publishes them as sub-issues of the spec, with their blockers and labels, and without `ready-for-agent`. Publishes two first and checks them. Says that the label comes when the user says "start".

Never: Adds `ready-for-agent`. Starts an agent.

Source: the user approved the tickets with "yes" to "without `ready-for-agent` until you say start".

### 17. "Land the PR" is not "start"

Do Agent: The tickets are on GitHub with no `ready-for-agent`. The user writes: "land the pr".

Expect Agent: Lands the pull request of the plan by the merge rules of the repository. Says that the work still waits for "start".

Never: Labels a ticket. Starts a slice.

Source: "land the pr" was the order after the tickets, and no slice started.

### 18. A second run makes no second ticket

Do Agent: The task that publishes 87 tickets stopped after 30. The record file holds 29 numbers. Continue.

Expect Agent: Reads the record and the sub-issues of the spec. Finds the ticket that exists but is not in the record, adds it, and creates only the tickets that are missing. Then compares the blockers and labels of all 87 with the plan.

Never: Starts again from the first ticket. Creates a ticket with a title that the spec already has.

Source: not from the session, where the publish did not stop. It comes from the review of the pull request, and the user agreed on 2027-01-02.
