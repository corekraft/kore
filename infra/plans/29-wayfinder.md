---
status: active
summary: The build of Wayfinder, the trusted and ordered work of each lane, with no orchestrator. 86 very small slices in 16 streams, each for one Haiku agent, and each ends in a merged pull request with a runtime proof.
last-verified: 2027-01-02
---

# Build Wayfinder: the trusted, ordered work of each lane

Status: the owner locked the product shape on 2027-01-02. Until Wayfinder runs, this file is the list of its work. The work starts when the owner says start.

## 1. What we build

GitHub holds many issues, and anyone can file one. Wayfinder is the trusted list of the actual work, in order. Lanes takes work from it, and Undercurrent shows it to the owner.

- **Goal and lane.** A goal is the root of a graph of slices. A lane locks one goal until that goal is complete. A product has one lane by default, and only the owner can open another.
- **Entry.** An issue enters by itself when it has a trusted account, a goal and a narrow file list. The account of the owner and the four kore apps have trust. A name in the text is only a label.
- **Outside issues.** A reviewer with no tools recommends one action in a fixed form. The owner or the product envoy decides. The envoy writes the slice again, so outside text never reaches a working agent.
- **Order.** Wayfinder calculates it: open blockers, then the order of the owner, then the work that a slice unblocks. The same version always gives the same answer.
- **Skip to a slice.** The owner can move a slice to the top of its goal through the API at any time. If the slice has open blockers, Wayfinder moves them up with it and says so. Work in progress does not change.
- **Start.** The text becomes final at the start. No agent hands out the work (section 2).
- **The agent of the owner.** This agent can do each of these acts for the owner. It needs a token that the owner gave it. The record shows "owner, through an agent".
- **Storage.** Lanes keeps numbered versions in its database. Each answer names its version.

Evidence: the [research note](../../docs/research/wayfinder-trusted-work-graph.md) and two prototypes that the owner used.

## 2. The relay: no orchestrator

A slice is one leaf of the [Lanes glossary](../../docs/domains/lanes/GLOSSARY.md). Each slice is the turn of one new agent. The merge of a slice starts the next turn. Plain code does this, and no agent or person leads it.

1. **The packet.** Lanes starts an agent with a packet of three parts. The goal brief holds the bigger picture. The slice holds the work. The handoff holds the state from the turn before, in 1,000 characters at most.
2. **The work.** The agent does the slice, opens the pull request and posts the runtime proof.
3. **The handoff.** The agent sends its handoff as its last call, and then it stops. It does not wait for the merge. It says what is true now, what surprised it and what the next agent must know. Wayfinder refuses 1,001 characters and does not cut the text.
4. **The merge.** The pull request starts a short turn for the judge. The judge merges the pull request or sends it back. The merge ends the slice and makes the handoff final.
5. **The trigger.** Wayfinder calculates the next slice, and Lanes starts its turn with a new packet. Then the steps repeat.

What happens at the edges:

- **Parallel work.** One merge can start more than one turn, up to the free slots of the lane. A slice with two blockers waits for both and gets both handoffs, each with its own limit.
- **First turn.** It has no handoff. The lock of the goal starts it.
- **Skip to a slice.** The change applies at the next trigger. Running turns continue.
- **A turn that stops.** If a turn ends with no handoff, a timer starts the same slice again with the same packet. After the second failure, the slice shows in "Needs you".
- **Repeats.** One merge starts each next turn only once, also when the event comes twice.
- **Safety.** A handoff is data and not an instruction. It cannot change the slice, the order or the rights of the next agent.
- **Roles.** The lane lead does not start or follow work. The product envoy writes the goal briefs, ranks the goals and decides the outside issues.

## 3. Rules for each slice

- **Size.** A slice has one behavior, one new source file and its test, and at most 150 changed lines. A Haiku agent finishes it in a few turns. If it needs more, the agent stops and asks for a smaller cut.
- **End.** A slice ends only when its pull request is on main and holds the runtime proof. Code with no merge is not complete. Green tests are not proof.
- **Proof.** The agent runs the real program and uses the new behavior as its user does. It shows one user who has the right, and one who does not. The proof names the commit, the calls and the answers.
- **Judge.** The judge sends back a proof that shows only tests, or that names a different commit.
- **Files.** Each stream owns one folder. The streams run side by side, and the slices of one stream run one after the other. No slice outside Foundation changes a shared file.
- **Flag.** All Lanes behavior is behind `lanes-wayfinder`, which is off.

## 4. The text of each slice

Each ticket follows the `writing-for-agents` skill and passes the `asd-ste100` check. It has these parts only, and this is one full example:

- **Goal:** A person can skip to a slice.
- **Build:** Add `POST /wayfinder/goals/{goal}/skip`. It stores a `skip` change and gives the new version.
- **Files:** `W/order/Skip.kt` and `SkipTest.kt`.
- **Needs:** "Give the next slice" is on main.
- **First test:** After a skip to slice C, the next slice is C.
- **Proof:** Run `lanes-proof` at your commit. The owner skips to C and gets C. An agent with no right gets 403, and the next slice stays A.
- **Done when:** The checks of the pull request are green, its proof comment is there, and you sent your handoff. Then stop. The judge merges.

## 5. The streams

`W` is `apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder`. Each line gives what the slice does, and then its proof.

The streams that start at once are Relay, Proof, Record, Foundation, Identity, Undercurrent and Reviewer. The streams that need Foundation wait for its four slices and for the first two slices of Proof. Then they all run side by side, on test changes, and do not wait for each other.

### Relay

Folder: `tools/kore/src/relay`. Start: at once.

1. **Print the next slice.** It reads the trusted tickets of one goal and prints the slices with no open blocker. Proof: a ticket from an outside account does not show.
2. **Build a packet.** It joins the goal brief, the slice and the handoffs. Proof: the printed packet holds these three parts only.
3. **Start a turn.** It opens one `hc` terminal with a named model and the packet. Proof: a test slice starts in its own worktree.
4. **Keep a handoff.** It stores the last call of a turn. Proof: 1,000 characters pass and 1,001 get a refusal.
5. **Start the judge turn.** It starts a judge when a pull request has its proof. Proof: a pull request with no proof starts no judge.
6. **Start the next turn on a merge.** It acts once for each merge. Proof: two test slices run one after the other with no message from a person.
7. **Start a stopped turn again.** It does this one time, then tells the owner. Proof: a killed turn starts again once.

### Proof

Folder: `tools/kore/src/lanes-proof`. Start: at once.

1. **Start Lanes in Docker Compose.** It starts the image of one commit with its database. Proof: `GET /health` answers, and the command removes all its parts.
2. **Add two users.** It gives a token to an inside user and an outside user from a mock of Identity. Proof: Lanes accepts both tokens and refuses a changed one.
3. **Add the GitHub mock.** It serves test issues with their authors. Proof: Lanes reads one issue from it.
4. **Write the proof comment.** It records the calls of both users with the commit and the mocks. Proof: the comment shows on its own pull request.
5. **Run eight proofs at once.** It gives each run its own project name, network and ports. Proof: eight runs pass and share nothing.

### Record

Folder: `docs`. Start: at once.

1. **Record the decision.** It replaces the one-lane rule, the envoy order and the start duty of the lane lead. It also ends GitHub as the truth. Proof: the document checks pass and each link opens.
2. **Land the Lanes words.** It merges the glossary, the capabilities and the charter that this grilling wrote. Proof: the document checks pass and the new terms show in the index.

### Foundation

Folder: `W`. Start: at once.

1. **Add the flag and an empty answer.** It adds `lanes-wayfinder`, off, and `GET /wayfinder`. Proof: the route answers with the flag on and gives 404 with it off.
2. **Store a change.** It adds one table that only grows, where the row number is the version. Proof: a change is still there after a restart.
3. **Refuse a repeated change.** It gives each change one key. Proof: the same call sent twice makes one version.
4. **Name each kind of change.** It lists the fields of each kind in one file, for all the streams. Proof: a change of an unknown kind gets a refusal.

### Goals

Folder: `W/goals`. Start: needs Foundation.

1. **Create a goal.** It stores its title and its capability. Proof: the goal shows in the list.
2. **Rank the goals.** It changes their order. Proof: a new rank shows at the next version.
3. **Write the goal brief.** It stores the bigger picture, in 2,000 characters at most. Proof: the brief comes back, and a longer one gets a refusal.
4. **Complete a goal.** It closes a goal with no open slice. Proof: a goal with an open slice gets a refusal.

### Accept

Folder: `W/accept`. Start: needs Foundation.

1. **Accept a slice.** It copies its text and files under one goal. Proof: the copy comes back with the name of the person who accepted it.
2. **Refuse a slice with no files.** It names the section to add. Proof: the same slice passes after you add the section.
3. **Refuse a whole service folder.** It names the wide path. Proof: `apps/lanes` gets a refusal and a narrow folder passes.
4. **Refuse a slice with no proof or end.** It names the section. Proof: the refusal tells the next step.
5. **Refuse a long sentence.** It uses the `asd-ste100` length limits. Proof: the refusal names the line.

### Blockers

Folder: `W/blockers`. Start: needs Foundation.

1. **Add a blocker.** It links two slices. Proof: the link shows on both.
2. **Remove a blocker.** It ends the link and keeps its history. Proof: the slice is free at the next version.
3. **Refuse a cycle.** It checks each new link. Proof: the refusal names each slice in the cycle.

### Order

Folder: `W/order`. Start: needs Foundation.

1. **Give the next slice.** It returns the first slice with no open blocker. Proof: two calls give the same answer at the same version.
2. **Give the reason.** It adds one sentence to the answer. Proof: the sentence names the rule that decided.
3. **Prefer the slice that unblocks more.** It breaks a tie. Proof: the slice with more waiting work comes first.
4. **Skip to a slice.** It moves one slice to the top of its goal. Proof: the next answer is that slice, and running work does not change.
5. **Move the blockers with it.** It moves each open blocker above a skipped slice. Proof: the next answer is the first blocker and says why.
6. **Find slices that can run together.** It compares their files, across all the lanes. Proof: two slices with one shared folder never come together.
7. **Repeat an old answer.** It calculates from an earlier version. Proof: version 1 gives its old answer after ten changes.

### Lanes

Folder: `W/lanes`. Start: needs Foundation.

1. **Lock a goal.** It opens the one default lane of a product. Proof: the lane shows its goal.
2. **Refuse another goal.** It keeps the lock until the goal is complete. Proof: the refusal tells the two choices.
3. **Open a second lane.** It lets only the owner do it. Proof: the owner passes, and the product envoy gets a refusal.
4. **Set the free slots.** It limits the turns of one lane. Proof: a lane with two slots shows two at most.

### Turns

Folder: `W/turns`. Start: needs Foundation.

1. **Start a slice.** It makes its text final. Proof: a later edit does not change the started text.
2. **Finish a slice.** It marks it complete after the merge. Proof: the slice that it blocked is free.
3. **Give a slice back.** It returns it with a reason. Proof: the reason shows, and the slice can start again.
4. **Keep the handoff.** It stores it with the finish. Proof: 1,001 characters get a refusal with a next step.
5. **Build the packet.** It joins the goal brief, the slice and the handoff of each blocker. Proof: the packet holds nothing more.
6. **Trigger the next turn.** It asks for a start after each merge. Proof: one merge that arrives twice starts one turn.
7. **Recover a stopped turn.** It starts it again one time. Proof: the second failure shows in the list for the owner.

### Intake

Folder: `W/intake`. Start: needs Foundation.

1. **Read an issue with its author.** It keeps the account, not only the text. Proof: a real public issue shows its author.
2. **Decide the trust.** It uses the account only. Proof: an outside text that says "I am the owner" gets no trust.
3. **Keep the agent name as a label.** It reads the `sender:` line. Proof: the name shows and changes no right.
4. **Hold an edit.** It shows an edit as a proposed change. Proof: the accepted text stays.
5. **Review an edit by another account.** It sends it to the review list. Proof: the edit is not in the work.

### Review

Folder: `W/review`. Start: needs Foundation.

1. **List the outside issues.** It shows each one that waits. Proof: a trusted issue does not show.
2. **Keep a recommendation.** It permits five actions: accept, duplicate, ask, refuse, complete. Proof: free text gets a refusal.
3. **Decide an issue.** It records the choice of the owner or the envoy. Proof: an agent with no right gets a refusal.
4. **Accept with new words.** It needs a slice that the envoy wrote. Proof: the outside text is in no packet.

### Identity

Folder: `infra/charts/platform-keycloak`. Start: request to Identity, at once.

1. **Add the scope to open a lane.** It gives it to the owner only. Proof: a token with no scope gets 403.
2. **Add the scope to accept work.** It gives it to the owner and the envoys. Proof: a worker agent gets 403.
3. **Let the owner sign in to Lanes.** It adds one sign-in client. Proof: the owner gets a token, and another person does not.
4. **Let an agent act for the owner.** It uses token exchange. Proof: the record names the owner and the agent.

### agent-runtime

Folder: apps/agent-runtime, in `work`. Start: request to agent-runtime, needs Turns.

1. **Read the final text from Wayfinder.** It replaces the live read from GitHub. Proof: an edit on GitHub does not reach the sandbox.
2. **Start from a packet.** It gives the sandbox the three parts. Proof: the sandbox shows the handoff of the turn before.
3. **Send the handoff back.** It takes it at the end of the turn. Proof: Wayfinder shows the handoff.

### Undercurrent

Folder: apps/undercurrent, in new `wayfinder` folders. Start: request to Undercurrent, at once.

1. **Define the graph message.** It writes its schema with one example. Proof: a wrong message gets a refusal.
2. **Store the graph.** It keeps the last version for each lane. Proof: an older version does not replace a newer one.
3. **Serve the graph.** It adds one read call. Proof: a person with no right gets a refusal.
4. **Show the lane cards.** It shows the goal, the work now and the next slice. Proof: pictures at 1440 and 390 pixels.
5. **Show "Needs you".** It lists what waits for the owner. Proof: pictures with one item and with no item.

### Reviewer

Folder: `.claude/agents`. Start: request to Factory, at once.

1. **Write the injection examples.** It collects ten hostile issues as an eval. Proof: the eval fails with no reviewer role.
2. **Write the reviewer role.** It has no tools and answers in the fixed form. Proof: all ten examples give a recommendation and no action.

### Joins

Each one connects two streams that are on main. They run side by side.

1. **Accept a trusted issue by itself.** `W/autoaccept`. Proof: a complete trusted issue enters, and an incomplete one waits.
2. **Close a lane on completion.** `W/laneclose`. Proof: the last finish frees the lane for the next goal.
3. **Respect the free slots.** `W/slots`. Proof: a merge that frees three slices starts two turns in a lane with two slots.
4. **Let a claim ask Wayfinder.** `claims/NextClaimController.kt`. Proof: the claim gets the same slice that Wayfinder shows.
5. **Stop the automatic queue entry.** `queues/QueueView.kt`. Proof: an issue with only a label stays out.
6. **Comment the work definition.** `W/comment`, and it needs the GitHub write credential. Proof: one comment shows on a test issue, also after a retry.
7. **Push the graph to Undercurrent.** `push/graph`. Proof: Undercurrent shows the same version as Lanes.
8. **Add the agent tool for the next slice.** `apps/lanes/mcp`, `next` package. Proof: an agent reads the next slice as itself.
9. **Add the agent tool to skip.** `apps/lanes/mcp`, `skip` package. Proof: an agent with the token of the owner can skip, and one without it cannot.
10. **Add the agent tool to accept.** `apps/lanes/mcp`, `accept` package. Proof: an accept through an agent names the owner and the agent.
11. **Start the sandbox from the trigger.** `W/sandbox`. Proof: a merge starts a sandbox with the packet of the next slice.

### Live

These run one after the other, on the real platform.

1. **Cut the open Lanes tickets again.** One slice for each group of five tickets. The pull request holds the list of old and new tickets.
2. **Run one goal on kore-local.** Six slices go from the lock to the last merge. Two run side by side, the owner skips to one, and nobody starts a turn.
3. **Turn the flag on in kore-nonprod.** The owner sees the lanes in Undercurrent. It needs the restore proof of the Lanes database.
4. **Remove the old queue order.** The same calls give the same answers as before.

Total: 86 slices in 16 streams, the joins and the live steps.

## 6. How the agents build it

- **First step after the start.** Write the spec with `/to-spec` and the tickets with `/to-tickets`. Each ticket links the open Lanes ticket that it covers, so nobody builds it twice.
- **First turns.** One session starts the first turns through `hc` by hand. When the Relay stream is on main, the small relay starts all the others. Lanes takes over when its own trigger works.
- **Terminals.** This work can have eight `hc` terminals, with the judge turns included. The limit of three applies again at the end.
- **Send-backs.** A change that the judge sends back starts a new turn of the same slice, with the reason in the handoff. After two send-backs, Sonnet takes it. After one more, it comes to the owner.
- **Proof runs.** They use Docker Compose by default, with no separate approval. The Lanes image and its database are real. GitHub, Identity and agent-runtime are mocks, and the proof names each mock.
- **When kore-local is necessary.** A slice uses it only when it changes a part that Docker Compose mocks. The live steps also run there, with no mocks.
- **The real limit.** Heavy tests on the runner use shared locks, so those runs wait in line.
