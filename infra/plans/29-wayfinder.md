---
status: active
summary: The build of Wayfinder, the trusted and ordered work of each lane, with no orchestrator. 94 very small slices in 16 streams, the joins and the live steps, each for one Haiku agent, and each ends in a merged pull request with a runtime proof.
last-verified: 2027-01-02
---

# Build Wayfinder: the trusted, ordered work of each lane

Status: the owner locked the product shape on 2027-01-02. Until Wayfinder runs, this file is the list of its work. The [spec](https://github.com/corekraft/kore/issues/10042) and its 89 tickets are on GitHub. The build starts when the owner says start.

## 1. What we build

GitHub holds many issues, and anyone can file one. Wayfinder is the trusted list of the actual work, in order. Lanes takes work from it, and Undercurrent shows it to the owner.

- **Goal and lane.** A goal is the root of a graph of slices. A lane locks one goal until that goal is complete. A product has one lane by default, and only the owner can open another.
- **Entry.** An issue enters by itself when it has a trusted account, a goal and a narrow file list. The account of the owner and the four kore apps have trust. A name in the text is only a label.
- **Outside issues.** A reviewer with no tools recommends one action in a fixed form. The owner or the product envoy decides. The envoy writes the slice again, so outside text never reaches a working agent.
- **Order.** Wayfinder calculates it: open blockers, then the order of the owner, then the work that a slice unblocks. The same version always gives the same answer.
- **Skip to a slice.** The owner can move a slice to the top of its goal through the API at any time. If the slice has open blockers, Wayfinder moves them up with it and says so. Work in progress does not change.
- **Start.** The text becomes final at the start. No agent hands out the work, as "The relay: no orchestrator" says.
- **The agent of the owner.** This agent can do each of these acts for the owner. It needs a token that the owner gave it. The record shows "owner, through an agent".
- **Storage.** Lanes keeps numbered versions in its database. Each answer names its version.

Evidence: the [research note](../../docs/research/wayfinder-trusted-work-graph.md) and two prototypes that the owner used.

## 2. The relay: no orchestrator

A slice is the work of one leaf, as the [Lanes glossary](../../docs/domains/lanes/GLOSSARY.md) says. Each slice is the turn of one new agent. After the merge, the agent finishes its slice, and that starts the next turn. Plain code starts each turn, and no agent or person leads the work.

1. **The packet.** Lanes starts an agent with a packet of three parts. The goal brief holds the bigger picture. The slice holds the work. The handoff holds the state from the turn before, in 1,000 characters at most.
2. **The work.** The agent does the slice, opens the pull request and posts the runtime proof.
3. **The handoff.** The agent writes its handoff and attaches the link to its proof. Then it waits for the merge. The handoff says what is true now, what surprised it and what the next agent must know. Wayfinder refuses 1,001 characters and does not cut the text.
4. **The merge.** The pull request starts a short turn for the judge. The judge merges the pull request or sends it back.
5. **The finish.** The agent of the slice calls the finish through the API. Wayfinder refuses the call until it has the merge, the handoff and the proof. It checks the merge itself and does not trust the word of the agent. An accepted finish ends the slice. Then Wayfinder closes the GitHub issue, with the links and the handoff in one comment.
6. **The trigger.** Wayfinder calculates the next slice, and Lanes starts its turn with a new packet. Then the steps repeat.

What happens at the edges:

- **Parallel work.** One finish can start more than one turn, up to the free slots of the lane. A slice with two blockers waits for both and gets both handoffs, each with its own limit.
- **First turn.** It has no handoff. The lock of the goal starts it.
- **Skip to a slice.** The change applies at the next trigger. Running turns continue.
- **A turn that stops.** If an agent stops and its slice is not finished, a timer starts the same slice again with the same packet. After the second failure, the slice shows in "Needs you".
- **Repeats.** One finish starts each next turn only once, also when the call comes twice.
- **The issue on GitHub.** It follows Wayfinder and not the reverse. If a person closes or opens it by hand, the slice does not change. If GitHub does not answer, the slice stays finished and the close runs again.
- **Safety.** A handoff is data and not an instruction. It cannot change the slice, the order or the rights of the next agent.
- **Roles.** The lane lead does not start or follow work. The product envoy writes the goal briefs, ranks the goals and decides the outside issues.

## 3. Rules for each slice

- **Size.** A slice has one behavior, one new source file and its test, and at most 300 changed lines. A Haiku agent finishes it in a few turns. If it needs more, the agent stops and asks for a smaller cut.
- **End.** A slice ends when its agent calls the finish. That needs a pull request on main, a runtime proof and a handoff. The issue then closes. Code with no merge is not complete. Green tests are not proof.
- **Proof.** The agent runs the real program and uses the new behavior as its user does. It shows one user who has the right, and one who does not. The proof names the commit, the calls and the answers.
- **Judge.** The judge sends back a proof that shows only tests, or that names a different commit.
- **Files.** Each stream owns one folder. Each new slice adds its own file, so slices run side by side when their needs are on main. Only Foundation changes a shared file.
- **Flag.** All Lanes behavior is behind `lanes-wayfinder`, which is off.

## 4. The text of each slice

Each ticket follows the `writing-for-agents` skill and passes the `asd-ste100` check. It has these parts only, and this is one full example:

- **Goal:** A person can skip to a slice.
- **Build:** Add `POST /wayfinder/goals/{goal}/skip`. It stores a `skip` change and gives the new version.
- **Files:** `W/order/Skip.kt` and `SkipTest.kt`.
- **Needs:** "Give the next slice" is on main.
- **First test:** After a skip to slice C, the next slice is C.
- **Proof:** Run `lanes-proof` at your commit. The owner skips to C and gets C. An agent with no right gets 403, and the next slice stays A.
- **Done when:** The checks of the pull request are green, its proof comment is there, and your handoff is there. The judge merges. Then call the finish of your slice.

## 5. The streams

`W` is `apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder`. Each line gives what the slice does, and then its proof.

"Needs" names the slices that must be on main first. A slice with no needs can start at once.

- **First:** 11 slices need nothing.
- **Then:** the eight Lanes streams start together after [Load test changes](https://github.com/corekraft/kore/issues/10070). It loads an example goal, so no stream waits for another stream.
- **Last:** the joins connect the streams, and then the live steps run.

The longest chain has 13 slices.

### Relay

Folder: `tools/kore/src/relay`.

1. **[Print the next slice.](https://github.com/corekraft/kore/issues/10043)** It reads the trusted tickets of one goal and prints the slices with no open blocker. Proof: a ticket from an outside account does not show. Needs: nothing.
2. **[Build a packet.](https://github.com/corekraft/kore/issues/10044)** It joins the goal brief, the slice and the handoffs. Proof: the printed packet holds these three parts only. Needs: nothing.
3. **[Start a turn.](https://github.com/corekraft/kore/issues/10045)** It opens one `hc` terminal with a named model and the packet. Proof: a test slice starts in its own worktree. Needs: nothing.
4. **[Keep a handoff.](https://github.com/corekraft/kore/issues/10046)** It stores the last call of a turn. Proof: 1,000 characters pass and 1,001 get a refusal. Needs: nothing.
5. **[Start the judge turn.](https://github.com/corekraft/kore/issues/10054)** It starts a judge when a pull request has its proof. Proof: a pull request with no proof starts no judge. Needs: [Start a turn](https://github.com/corekraft/kore/issues/10045).
6. **[Start the next turn on a finish.](https://github.com/corekraft/kore/issues/10055)** It acts once for each finish. Proof: two test slices run one after the other with no message from a person.
   - Needs [Print the next slice](https://github.com/corekraft/kore/issues/10043).
   - Needs [Build a packet](https://github.com/corekraft/kore/issues/10044).
   - Needs [Start a turn](https://github.com/corekraft/kore/issues/10045).
   - Needs [Keep a handoff](https://github.com/corekraft/kore/issues/10046).
7. **[Start a stopped turn again.](https://github.com/corekraft/kore/issues/10065)** It does this one time, then tells the owner. Proof: a killed turn starts again once. Needs: [Start the next turn on a finish](https://github.com/corekraft/kore/issues/10055).
8. **[Finish a slice from the command line.](https://github.com/corekraft/kore/issues/10135)** The agent calls it after the merge, and it closes the issue. Proof: a slice with no proof stays open. Needs: [Keep the handoff](https://github.com/corekraft/kore/issues/10046), [Start the next turn on a finish](https://github.com/corekraft/kore/issues/10055).

### Proof

Folder: `tools/kore/src/lanes-proof`.

1. **[Start Lanes in Docker Compose.](https://github.com/corekraft/kore/issues/10047)** It adds the pinned Docker Compose tool and starts the image of one commit with its database. Proof: `GET /health` answers, and the command removes all its parts. Needs: nothing.
2. **[Add two users.](https://github.com/corekraft/kore/issues/10056)** It gives a token to an inside user and an outside user from a mock of Identity. Proof: Lanes accepts both tokens and refuses a changed one. Needs: [Start Lanes in Docker Compose](https://github.com/corekraft/kore/issues/10047).
3. **[Add the GitHub mock.](https://github.com/corekraft/kore/issues/10057)** It serves test issues with their authors. Proof: Lanes reads one issue from it. Needs: [Start Lanes in Docker Compose](https://github.com/corekraft/kore/issues/10047).
4. **[Write the proof comment.](https://github.com/corekraft/kore/issues/10066)** It records the calls of both users with the commit and the mocks. Proof: the comment shows on its own pull request. Needs: [Add two users](https://github.com/corekraft/kore/issues/10056).
5. **[Run eight proofs at once.](https://github.com/corekraft/kore/issues/10058)** It gives each run its own project name, network and ports. Proof: eight runs pass and share nothing. Needs: [Start Lanes in Docker Compose](https://github.com/corekraft/kore/issues/10047).
6. **[Load test changes.](https://github.com/corekraft/kore/issues/10070)** It fills the log of a proof run with the changes of an example goal. Proof: `GET /wayfinder` shows the version of the example, and a run with no example shows version 0. Needs: [Add two users](https://github.com/corekraft/kore/issues/10056), [Name each kind of change](https://github.com/corekraft/kore/issues/10068).

### Record

The pull request that adds this plan also completes the two slices of this stream. They are [Wayfinder Record: decide that Wayfinder orders the work and no agent leads it](https://github.com/corekraft/kore/issues/10048) and [Wayfinder Record: land the Wayfinder words and plan](https://github.com/corekraft/kore/issues/10059). The decision is [Wayfinder orders the accepted work, and the merge of each turn starts the next](../../docs/decisions/0516-wayfinder-orders-the-accepted-work-and-the-merge-of-each-turn-starts-the-next.md).

### Foundation

Folder: `W`.

1. **[Add the flag and an empty answer.](https://github.com/corekraft/kore/issues/10049)** It adds `lanes-wayfinder`, off, and `GET /wayfinder`. Proof: the route answers with the flag on and gives 404 with it off. Needs: nothing.
2. **[Store a change.](https://github.com/corekraft/kore/issues/10060)** It adds one table that only grows, where the row number is the version. Proof: a change is still there after a restart. Needs: [Add the flag and an empty answer](https://github.com/corekraft/kore/issues/10049).
3. **[Refuse a repeated change.](https://github.com/corekraft/kore/issues/10067)** It gives each change one key. Proof: the same call sent twice makes one version. Needs: [Store a change](https://github.com/corekraft/kore/issues/10060).
4. **[Name each kind of change.](https://github.com/corekraft/kore/issues/10068)** It lists the fields of each kind in one file, for all the streams. Proof: a change of an unknown kind gets a refusal. Needs: [Store a change](https://github.com/corekraft/kore/issues/10060).

### Goals

Folder: `W/goals`.

1. **[Create a goal.](https://github.com/corekraft/kore/issues/10073)** It stores its title and its capability. Proof: the goal shows in the list. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Rank the goals.](https://github.com/corekraft/kore/issues/10082)** It changes their order. Proof: a new rank shows at the next version. Needs: [Create a goal](https://github.com/corekraft/kore/issues/10073).
3. **[Write the goal brief.](https://github.com/corekraft/kore/issues/10083)** It stores the bigger picture, in 2,000 characters at most. Proof: the brief comes back, and a longer one gets a refusal. Needs: [Create a goal](https://github.com/corekraft/kore/issues/10073).
4. **[Complete a goal.](https://github.com/corekraft/kore/issues/10084)** It closes a goal with no open slice. Proof: a goal with an open slice gets a refusal. Needs: [Create a goal](https://github.com/corekraft/kore/issues/10073).

### Accept

Folder: `W/accept`.

1. **[Accept a slice.](https://github.com/corekraft/kore/issues/10074)** It copies its text and files under one goal. Proof: the copy comes back with the name of the person who accepted it. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Refuse a slice with no files.](https://github.com/corekraft/kore/issues/10085)** It names the section to add. Proof: the same slice passes after you add the section. Needs: [Accept a slice](https://github.com/corekraft/kore/issues/10074).
3. **[Refuse a whole service folder.](https://github.com/corekraft/kore/issues/10086)** It names the wide path. Proof: `apps/lanes` gets a refusal and a narrow folder passes. Needs: [Accept a slice](https://github.com/corekraft/kore/issues/10074).
4. **[Refuse a slice with no proof or end.](https://github.com/corekraft/kore/issues/10087)** It names the section. Proof: the refusal tells the next step. Needs: [Accept a slice](https://github.com/corekraft/kore/issues/10074).
5. **[Refuse a long sentence.](https://github.com/corekraft/kore/issues/10088)** It uses the `asd-ste100` length limits. Proof: the refusal names the line. Needs: [Accept a slice](https://github.com/corekraft/kore/issues/10074).

### Blockers

Folder: `W/blockers`.

1. **[Add a blocker.](https://github.com/corekraft/kore/issues/10075)** It links two slices. Proof: the link shows on both. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Remove a blocker.](https://github.com/corekraft/kore/issues/10089)** It ends the link and keeps its history. Proof: the slice is free at the next version. Needs: [Add a blocker](https://github.com/corekraft/kore/issues/10075).
3. **[Refuse a cycle.](https://github.com/corekraft/kore/issues/10090)** It checks each new link. Proof: the refusal names each slice in the cycle. Needs: [Add a blocker](https://github.com/corekraft/kore/issues/10075).

### Order

Folder: `W/order`.

1. **[Give the next slice.](https://github.com/corekraft/kore/issues/10076)** It returns the first slice with no open blocker. Proof: two calls give the same answer at the same version. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Give the reason.](https://github.com/corekraft/kore/issues/10091)** It adds one sentence to the answer. Proof: the sentence names the rule that decided. Needs: [Give the next slice](https://github.com/corekraft/kore/issues/10076).
3. **[Prefer the slice that unblocks more.](https://github.com/corekraft/kore/issues/10092)** It breaks a tie. Proof: the slice with more waiting work comes first. Needs: [Give the next slice](https://github.com/corekraft/kore/issues/10076).
4. **[Skip to a slice.](https://github.com/corekraft/kore/issues/10093)** It moves one slice to the top of its goal. Proof: the next answer is that slice, and running work does not change. Needs: [Give the next slice](https://github.com/corekraft/kore/issues/10076).
5. **[Move the blockers with it.](https://github.com/corekraft/kore/issues/10113)** It moves each open blocker above a skipped slice. Proof: the next answer is the first blocker and says why. Needs: [Skip to a slice](https://github.com/corekraft/kore/issues/10093).
6. **[Find slices that can run together.](https://github.com/corekraft/kore/issues/10094)** It compares their files, across all the lanes. Proof: two slices with one shared folder never come together. Needs: [Give the next slice](https://github.com/corekraft/kore/issues/10076).
7. **[Repeat an old answer.](https://github.com/corekraft/kore/issues/10095)** It calculates from an earlier version. Proof: version 1 gives its old answer after ten changes. Needs: [Give the next slice](https://github.com/corekraft/kore/issues/10076).

### Lanes

Folder: `W/lanes`.

1. **[Lock a goal.](https://github.com/corekraft/kore/issues/10077)** It opens the one default lane of a product. Proof: the lane shows its goal. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Refuse another goal.](https://github.com/corekraft/kore/issues/10096)** It keeps the lock until the goal is complete. Proof: the refusal tells the two choices. Needs: [Lock a goal](https://github.com/corekraft/kore/issues/10077).
3. **[Open a second lane.](https://github.com/corekraft/kore/issues/10097)** It lets only the owner do it. Proof: the owner passes, and the product envoy gets a refusal. Needs: [Lock a goal](https://github.com/corekraft/kore/issues/10077).
4. **[Set the free slots.](https://github.com/corekraft/kore/issues/10098)** It limits the turns of one lane. Proof: a lane with two slots shows two at most. Needs: [Lock a goal](https://github.com/corekraft/kore/issues/10077).

### Turns

Folder: `W/turns`.

1. **[Start a slice.](https://github.com/corekraft/kore/issues/10078)** It makes its text final. Proof: a later edit does not change the started text. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Finish a slice.](https://github.com/corekraft/kore/issues/10099)** It marks it complete. Proof: the slice that it blocked is free. Needs: [Start a slice](https://github.com/corekraft/kore/issues/10078).
3. **[Give a slice back.](https://github.com/corekraft/kore/issues/10100)** It returns it with a reason. Proof: the reason shows, and the slice can start again. Needs: [Start a slice](https://github.com/corekraft/kore/issues/10078).
4. **[Keep the handoff.](https://github.com/corekraft/kore/issues/10114)** It stores it with the finish. Proof: 1,001 characters get a refusal with a next step. Needs: [Finish a slice](https://github.com/corekraft/kore/issues/10099).
5. **[Build the packet.](https://github.com/corekraft/kore/issues/10079)** It joins the goal brief, the slice and the handoff of each blocker. Proof: the packet holds nothing more. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
6. **[Trigger the next turn.](https://github.com/corekraft/kore/issues/10115)** It asks for a start after each finish. Proof: one finish that arrives twice starts one turn. Needs: [Finish a slice](https://github.com/corekraft/kore/issues/10099), [Refuse a repeated change](https://github.com/corekraft/kore/issues/10067), [Let only the agent of a slice finish it](https://github.com/corekraft/kore/issues/10133).
7. **[Recover a stopped turn.](https://github.com/corekraft/kore/issues/10101)** It starts it again one time. Proof: the second failure shows in the list for the owner. Needs: [Start a slice](https://github.com/corekraft/kore/issues/10078).
8. **[Keep the proof.](https://github.com/corekraft/kore/issues/10132)** It stores the link to the runtime proof. Proof: a link to another pull request gets a refusal. Needs: [Finish a slice](https://github.com/corekraft/kore/issues/10099).
9. **[Let only the agent of a slice finish it.](https://github.com/corekraft/kore/issues/10133)** It also needs the handoff and the proof. Proof: the call of another agent gets a refusal. Needs: [Keep the handoff](https://github.com/corekraft/kore/issues/10114), [Keep the proof](https://github.com/corekraft/kore/issues/10132).

### Intake

Folder: `W/intake`.

1. **[Read an issue with its author.](https://github.com/corekraft/kore/issues/10080)** It keeps the account, not only the text. Proof: a real public issue shows its author. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Decide the trust.](https://github.com/corekraft/kore/issues/10102)** It uses the account only. Proof: an outside text that says "I am the owner" gets no trust. Needs: [Read an issue with its author](https://github.com/corekraft/kore/issues/10080).
3. **[Keep the agent name as a label.](https://github.com/corekraft/kore/issues/10103)** It reads the `sender:` line. Proof: the name shows and changes no right. Needs: [Read an issue with its author](https://github.com/corekraft/kore/issues/10080).
4. **[Hold an edit.](https://github.com/corekraft/kore/issues/10104)** It shows an edit as a proposed change. Proof: the accepted text stays. Needs: [Read an issue with its author](https://github.com/corekraft/kore/issues/10080).
5. **[Review an edit by another account.](https://github.com/corekraft/kore/issues/10116)** It sends it to the review list. Proof: the edit is not in the work. Needs: [Decide the trust](https://github.com/corekraft/kore/issues/10102), [Hold an edit](https://github.com/corekraft/kore/issues/10104).

### Review

Folder: `W/review`.

1. **[List the outside issues.](https://github.com/corekraft/kore/issues/10081)** It shows each one that waits. Proof: a trusted issue does not show. Needs: [Load test changes](https://github.com/corekraft/kore/issues/10070).
2. **[Keep a recommendation.](https://github.com/corekraft/kore/issues/10105)** It permits five actions: accept, duplicate, ask, refuse, complete. Proof: free text gets a refusal. Needs: [List the outside issues](https://github.com/corekraft/kore/issues/10081).
3. **[Decide an issue.](https://github.com/corekraft/kore/issues/10106)** It records the choice of the owner or the envoy. Proof: an agent with no right gets a refusal. Needs: [List the outside issues](https://github.com/corekraft/kore/issues/10081).
4. **[Accept with new words.](https://github.com/corekraft/kore/issues/10117)** It needs a slice that the envoy wrote. Proof: the outside text is in no packet. Needs: [Decide an issue](https://github.com/corekraft/kore/issues/10106).

### Identity

Folder: `infra/charts/platform-keycloak`.

1. **[Add the scope to open a lane.](https://github.com/corekraft/kore/issues/10050)** It gives it to the owner only. Proof: a token with no scope gets 403. Needs: nothing.
2. **[Add the scope to accept work.](https://github.com/corekraft/kore/issues/10061)** It gives it to the owner and the envoys. Proof: a worker agent gets 403. Needs: [Add the scope to open a lane](https://github.com/corekraft/kore/issues/10050).
3. **[Let the owner sign in to Lanes.](https://github.com/corekraft/kore/issues/10051)** It adds one sign-in client. Proof: the owner gets a token, and another person does not. Needs: nothing.
4. **[Let an agent act for the owner.](https://github.com/corekraft/kore/issues/10062)** It uses token exchange. Proof: the record names the owner and the agent. Needs: [Let the owner sign in to Lanes](https://github.com/corekraft/kore/issues/10051).

### agent-runtime

Folder: apps/agent-runtime, in `work`.

1. **[Read the final text from Wayfinder.](https://github.com/corekraft/kore/issues/10107)** It replaces the live read from GitHub, behind its own agent-runtime flag that is off. Proof: an edit on GitHub does not reach the sandbox. Needs: [Start a slice](https://github.com/corekraft/kore/issues/10078).
2. **[Start from a packet.](https://github.com/corekraft/kore/issues/10118)** It gives the sandbox the three parts. Proof: the sandbox shows the handoff of the turn before. Needs: [Read the final text from Wayfinder](https://github.com/corekraft/kore/issues/10107), [Build the packet](https://github.com/corekraft/kore/issues/10079).
3. **[Send the handoff back.](https://github.com/corekraft/kore/issues/10125)** It takes it at the end of the turn. Proof: Wayfinder shows the handoff. Needs: [Read the final text from Wayfinder](https://github.com/corekraft/kore/issues/10107), [Keep the handoff](https://github.com/corekraft/kore/issues/10114).

### Undercurrent

Folder: apps/undercurrent, in new `wayfinder` folders.

1. **[Define the graph message.](https://github.com/corekraft/kore/issues/10052)** It writes its schema with one example. Proof: a wrong message gets a refusal. Needs: nothing.
2. **[Store the graph.](https://github.com/corekraft/kore/issues/10063)** It keeps the last version for each lane. Proof: an older version does not replace a newer one. Needs: [Define the graph message](https://github.com/corekraft/kore/issues/10052).
3. **[Serve the graph.](https://github.com/corekraft/kore/issues/10069)** It adds one read call. Proof: a person with no right gets a refusal. Needs: [Store the graph](https://github.com/corekraft/kore/issues/10063).
4. **[Show the lane cards.](https://github.com/corekraft/kore/issues/10071)** It shows the goal, the work now and the next slice. Proof: pictures at 1440 and 390 pixels. Needs: [Serve the graph](https://github.com/corekraft/kore/issues/10069).
5. **[Show "Needs you".](https://github.com/corekraft/kore/issues/10072)** It lists what waits for the owner. Proof: pictures with one item and with no item. Needs: [Serve the graph](https://github.com/corekraft/kore/issues/10069).

### Reviewer

Folder: `.claude/agents`.

1. **[Write the injection examples.](https://github.com/corekraft/kore/issues/10053)** It collects ten hostile issues as an eval. Proof: the eval fails with no reviewer role. Needs: nothing.
2. **[Write the reviewer role.](https://github.com/corekraft/kore/issues/10064)** It has no tools and answers in the fixed form. Proof: all ten examples give a recommendation and no action. Needs: [Write the injection examples](https://github.com/corekraft/kore/issues/10053).

### Joins

Each one connects streams that are on main.

1. **[Accept a trusted issue by itself.](https://github.com/corekraft/kore/issues/10119)** `W/autoaccept`. Proof: a complete trusted issue enters, and an incomplete one waits.
   - Needs [Refuse a slice with no files](https://github.com/corekraft/kore/issues/10085).
   - Needs [Refuse a whole service folder](https://github.com/corekraft/kore/issues/10086).
   - Needs [Refuse a slice with no proof or end](https://github.com/corekraft/kore/issues/10087).
   - Needs [Refuse a long sentence](https://github.com/corekraft/kore/issues/10088).
   - Needs [Decide the trust](https://github.com/corekraft/kore/issues/10102).
2. **[Close a lane on completion.](https://github.com/corekraft/kore/issues/10120)** `W/laneclose`. Proof: the last finish frees the lane for the next goal. Needs: [Complete a goal](https://github.com/corekraft/kore/issues/10084), [Lock a goal](https://github.com/corekraft/kore/issues/10077).
3. **[Respect the free slots.](https://github.com/corekraft/kore/issues/10126)** `W/slots`. Proof: a finish that frees three slices starts two turns in a lane with two slots. Needs: [Set the free slots](https://github.com/corekraft/kore/issues/10098), [Trigger the next turn](https://github.com/corekraft/kore/issues/10115).
4. **[Let a claim ask Wayfinder.](https://github.com/corekraft/kore/issues/10108)** `claims/NextClaimController.kt`. Proof: the claim gets the same slice that Wayfinder shows. Needs: [Give the next slice](https://github.com/corekraft/kore/issues/10076).
5. **[Stop the automatic queue entry.](https://github.com/corekraft/kore/issues/10121)** `queues/QueueView.kt`. Proof: an issue with only a label stays out. Needs: [Let a claim ask Wayfinder](https://github.com/corekraft/kore/issues/10108).
6. **[Comment the work definition.](https://github.com/corekraft/kore/issues/10109)** `W/comment`, and it needs the GitHub write credential. Proof: one comment shows on a test issue, also after a retry. Needs: [Start a slice](https://github.com/corekraft/kore/issues/10078), [the GitHub write adapter](https://github.com/corekraft/kore/issues/7474).
7. **[Push the graph to Undercurrent.](https://github.com/corekraft/kore/issues/10110)** `push/graph`. Proof: Undercurrent shows the same version as Lanes.
   - Needs [Give the next slice](https://github.com/corekraft/kore/issues/10076).
   - Needs [Lock a goal](https://github.com/corekraft/kore/issues/10077).
   - Needs [Store the graph](https://github.com/corekraft/kore/issues/10063).
8. **[Add the agent tool for the next slice.](https://github.com/corekraft/kore/issues/10111)** `apps/lanes/mcp`, `next` package. Proof: an agent reads the next slice as itself. Needs: [Give the next slice](https://github.com/corekraft/kore/issues/10076).
9. **[Add the agent tool to skip.](https://github.com/corekraft/kore/issues/10122)** `apps/lanes/mcp`, `skip` package. Proof: an agent with the token of the owner can skip, and one without it cannot. Needs: [Skip to a slice](https://github.com/corekraft/kore/issues/10093), [Let an agent act for the owner](https://github.com/corekraft/kore/issues/10062).
10. **[Add the agent tool to accept.](https://github.com/corekraft/kore/issues/10112)** `apps/lanes/mcp`, `accept` package. Proof: an accept through an agent names the owner and the agent.
   - Needs [Accept a slice](https://github.com/corekraft/kore/issues/10074).
   - Needs [Add the scope to accept work](https://github.com/corekraft/kore/issues/10061).
   - Needs [Let an agent act for the owner](https://github.com/corekraft/kore/issues/10062).
11. **[Start the sandbox from the trigger.](https://github.com/corekraft/kore/issues/10127)** `W/sandbox`. Proof: a finish starts a sandbox with the packet of the next slice. Needs: [Trigger the next turn](https://github.com/corekraft/kore/issues/10115), [Start from a packet](https://github.com/corekraft/kore/issues/10118).
12. **[Check the finish against the merge event.](https://github.com/corekraft/kore/issues/10123)** `W/mergeevent`. Proof: a finish with a signed merge event passes, and one with an unsigned event gets a refusal. Needs: [Finish a slice](https://github.com/corekraft/kore/issues/10099), [the GitHub event intake](https://github.com/corekraft/kore/issues/7513), [Let only the agent of a slice finish it](https://github.com/corekraft/kore/issues/10133).
13. **[Run one small goal through the API.](https://github.com/corekraft/kore/issues/10124)** `tools/kore/src/lanes-proof/goal`. Proof: a goal goes from creation to its last finish with no loaded test changes.
   - Needs [Create a goal](https://github.com/corekraft/kore/issues/10073).
   - Needs [Accept a slice](https://github.com/corekraft/kore/issues/10074).
   - Needs [Add a blocker](https://github.com/corekraft/kore/issues/10075).
   - Needs [Give the next slice](https://github.com/corekraft/kore/issues/10076).
   - Needs [Lock a goal](https://github.com/corekraft/kore/issues/10077).
   - Needs [Finish a slice](https://github.com/corekraft/kore/issues/10099).
   - Needs [Let only the agent of a slice finish it](https://github.com/corekraft/kore/issues/10133).
14. **[Close the GitHub issue on a finish.](https://github.com/corekraft/kore/issues/10134)** `W/issueclose`. Proof: a test issue closes with one comment, also after a retry. Needs: [Let only the agent of a slice finish it](https://github.com/corekraft/kore/issues/10133), [the GitHub write adapter](https://github.com/corekraft/kore/issues/7474).
15. **[Add the agent tool to finish.](https://github.com/corekraft/kore/issues/10136)** `apps/lanes/mcp`, `finish` package. Proof: the agent of a slice finishes it, and another agent cannot. Needs: [Let only the agent of a slice finish it](https://github.com/corekraft/kore/issues/10133).

### Live

These run one after the other, on the real platform.

1. **[Cut the open Lanes tickets again.](https://github.com/corekraft/kore/issues/10128)** This ticket covers the first five tickets. The pull request holds the list of old and new tickets, and one more ticket follows for each next five. Needs: [Accept a trusted issue by itself](https://github.com/corekraft/kore/issues/10119).
2. **[Run one goal on kore-local.](https://github.com/corekraft/kore/issues/10129)** Six slices go from the lock to the last finish. Two run side by side, the owner skips to one, and nobody starts a turn.
   - Needs [Cut the open Lanes tickets again](https://github.com/corekraft/kore/issues/10128).
   - Needs [Close a lane on completion](https://github.com/corekraft/kore/issues/10120).
   - Needs [Respect the free slots](https://github.com/corekraft/kore/issues/10126).
   - Needs [Push the graph to Undercurrent](https://github.com/corekraft/kore/issues/10110).
   - Needs [Add the agent tool to skip](https://github.com/corekraft/kore/issues/10122).
   - Needs [Start the sandbox from the trigger](https://github.com/corekraft/kore/issues/10127).
   - Needs [Check the finish against the merge event](https://github.com/corekraft/kore/issues/10123).
   - Needs [Run one small goal through the API](https://github.com/corekraft/kore/issues/10124).
   - Needs [the Lanes app record on kore-local](https://github.com/corekraft/kore/issues/9380).
   - Needs [Close the GitHub issue on a finish](https://github.com/corekraft/kore/issues/10134).
   - Needs [Add the agent tool to finish](https://github.com/corekraft/kore/issues/10136).
3. **[Turn the flag on in kore-nonprod for one user.](https://github.com/corekraft/kore/issues/10130)** The flag was off on main until now, which is the observe stage. The one user is the owner, with one lane. The same pull request stops the small relay for that lane, so one merge never starts a slice twice.
   - Needs [Run one goal on kore-local](https://github.com/corekraft/kore/issues/10129).
   - Needs [the signed and released Lanes image](https://github.com/corekraft/kore/issues/7731).
   - Needs [the backup and tested restore of the Lanes database](https://github.com/corekraft/kore/issues/7732).
4. **[Remove the old queue order and the small relay.](https://github.com/corekraft/kore/issues/10131)** It starts only after the proof of the all-users stage. The same calls give the same answers as before. Needs: [Turn the flag on in kore-nonprod for one user](https://github.com/corekraft/kore/issues/10130) and the three stages below.

The flag then goes on in three more stages: a group of lanes, a percentage of the lanes, and all lanes. Each stage has its own ticket and runtime proof. File each ticket when the stage before it has its proof.

Total: 94 slices.

### Open tickets that this work touches

- [Lanes shows which tickets can start side by side](https://github.com/corekraft/kore/issues/9814): [Find slices that can run together](https://github.com/corekraft/kore/issues/10094) covers its first question only. The other questions stay there.
- [A new issue enters the queue with no session](https://github.com/corekraft/kore/issues/9538): Lanes has this behavior now. [Accept a trusted issue by itself](https://github.com/corekraft/kore/issues/10119) and [Stop the automatic queue entry](https://github.com/corekraft/kore/issues/10121) replace it.
- [The lane-lead role definition](https://github.com/corekraft/kore/issues/7520): The decision record takes the start of work out of this role, so it needs a new text.
- [The grants for Lanes callers and the sign-in for the lanes view](https://github.com/corekraft/kore/issues/7730): the Identity slices are parts of this request.

## 6. How the agents build it

- **The tickets hold the detail.** Each ticket is a sub-issue of the [spec](https://github.com/corekraft/kore/issues/10042). It has the label `capability:wayfinder`. If a ticket changes, this plan changes with it.
- **One ticket for each slice.** Each ticket has the parts that "The text of each slice" gives, one shape label and its blockers. It links the open Lanes ticket that it covers, so nobody builds it twice.
- **No early start.** The tickets get the label `ready-for-agent` only when the owner says start. The decision record lands first.
- **First turns.** One session starts the first turns through `hc` by hand. When the Relay stream is on main, the small relay starts all the others. Lanes takes over when its own trigger works.
- **Terminals.** This work can have eight `hc` terminals, with the judge turns included. The limit of three applies again at the end.
- **Send-backs.** The agent waits for the judge, so it gets the reason and corrects its change. If that agent stopped, a new turn of the same slice starts with the reason in the handoff. After two send-backs, Sonnet takes it. After one more, it comes to the owner.
- **Proof runs.** They use Docker Compose by default, with no separate approval. The Lanes image and its database are real. GitHub, Identity and agent-runtime are mocks, and the proof names each mock.
- **When kore-local is necessary.** A slice uses it only when it changes a part that Docker Compose mocks. The live steps also run there, with no mocks.
- **The real limit.** Heavy tests on the runner use shared locks, so those runs wait in line.
