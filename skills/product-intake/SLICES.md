# Slices and tickets

The standing rules of the user for the breakdown in `product-intake`. The user can change a number for one request.

Where this file and `/to-tickets` disagree, this file wins. Three points differ:

- A slice is one behavior in one stream, and not a path through every layer.
- A ticket names its exact files.
- No ticket gets `ready-for-agent` before the user says "start", because that label lets agents take the ticket.

## A slice

- **Size:** one behavior, one new source file with its test, and at most 300 changed lines. A Haiku agent finishes it in a few turns.
- **Files:** it names the exact files or the narrow folder that it changes. A whole service folder, such as `apps/lanes`, stops all parallel work. Cut such a slice again in the same answer. Show each new slice with its behavior, its files and its size, also when another plan has similar slices.
- **End:** its pull request is on main and holds the proof that the application ran. Green tests alone are not proof. A slice with no runtime effect, such as a decision record, needs green document checks instead.
- **Finish:** after the merge, the same agent finishes the slice. It closes the ticket and sets each status to the true state.
- **Proof:** the agent runs the real program and uses the new behavior as its user does. The proof names the commit, the calls, the answers and each mock. The proof rule of the repository adds the details. In kore, read `docs/principles/testing/try-it-then-observe-it.md`.
- **Place of the proof:** Docker Compose by default, with a separate project for each run, so that slices can prove in parallel. Check that the host has it. If it does not, make it the first slice of the plan. In kore, use kore-local only for live steps, or when the slice changes a part that Compose mocks.

## Staged rollout

A merge changes nothing that users see ([A change activates in stages, each on proof](../../docs/principles/platform/change-activates-in-stages.md)).

- Each ticket names its safety pattern. A ticket that changes behavior also names its flag, which starts off.
- A goal maps to one capability. Its chain is decision, contract, build behind the flag, live proof and activation ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../docs/decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Each merge closes its ticket. A live proof or an activation with no merge closes its ticket when its result is on record. The capability is complete only after its activation.
- A change with no runtime effect skips the chain.

## The order

- Put parallel streams first. Each stream owns one folder.
- When several streams wait for one foundation, keep the foundation short and load example data, so that the streams can start. Connect them in later join slices, and let one join run the whole path with no example data. A plan with one stream needs none of this.
- Check the blocker graph for cycles. In kore, run `node skills/bin/harness.mjs plan graph-check` on the draft file. Its `--help` names the option.

## No orchestrator

The rule is the principle [No agent leads the work](../../docs/principles/platform-agents/no-agent-leads-the-work.md). Each slice is the turn of one new agent. That agent gets only three things:

1. the brief, which gives the bigger picture
2. the slice
3. the handoff from the turn before, in 1,000 characters at most

The agent gets its checks green, posts the proof and writes its handoff. The judge merges. Then the agent finishes its slice, and that finish starts the next turn. Write each ticket so that an agent with only these three things can finish it.

Check in stage 5 that the repository has a tool that starts the next turn. If it has none, tell the user, and ask who starts each turn until the tool exists.

The one who starts a turn is only a starter, and not a lead. The blocker graph sets the order. The starter starts a new agent for the next slice that has no open blocker. It does not choose, assign, change or explain the work. Write this limit each time that you name a starter.

In kore, the lane lead is the starter until the flag of Wayfinder is on. Give this as the present state, and ask the user to confirm it.

## A ticket

Each ticket follows `writing-for-agents` and has these parts:

- **Goal:** one sentence.
- **What to build:** the exact route, command or behavior.
- **Files:** the paths, and the line "Change no other file. If you need one, stop and give the slice back with the reason."
- **First test:** the test that fails first.
- **Runtime proof:** what the proof rule of the repository asks the ticket to declare. In kore: the kind of user, the inside identity, the outside identity, the environment, the action and the expected result for each identity.
- **Safety pattern:** the pattern, and the flag if the ticket changes behavior.
- **Done when:** the checklist. It ends with the handoff, the merge, the closed ticket and the true statuses.
- **Edges:** each blocker, by its title with a link.
- **Parent:** the spec and the plan.

If the repository has its own ticket format, use its section names. In kore, `docs/agents/issue-tracker.md` requires a `**Shape:**` line, a `## Files` section that tools read, and a `## Edges` section that gives the kind of each edge.

Publish each ticket as a sub-issue of the spec, with native blocked-by links.

Labels in kore: one shape label, the label of the product and `capability:<name>`. Create the capability label if it does not exist. Before you put one product label on tickets that change another product, check how the product guard of the repository treats them.
