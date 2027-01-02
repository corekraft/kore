# No agent leads the work

No agent gives out the work, follows it or passes results between other agents.
Each piece of work is the turn of one new agent, and the finish of one turn
starts the next.

- **Three inputs.** The agent of a turn gets the brief with the bigger picture,
  its own slice, and the handoff from the turn before. A handoff has 1,000
  characters at most.
- **One owner from start to finish.** The same agent does the slice, proves that
  the application ran and finishes the slice after the merge. It closes the
  ticket and sets each status to the true state.
- **Plain code starts the next turn.** A tool reads the recorded state and
  starts the next agent. It decides nothing that needs judgment.
- **The state is in the record.** When an agent stops, a new agent continues
  from the record and not from the memory of a lead.

An agent that leads is one point where all the work can stop. Its context also
fills with the work of the others.

Kore moves to this rule in stages. Until the flag of Wayfinder is on, the lane
leads and the present queue start the work. The decision is
[Wayfinder orders the accepted work, and the merge of each turn starts the next](../../decisions/0516-wayfinder-orders-the-accepted-work-and-the-merge-of-each-turn-starts-the-next.md).

Part of the [Platform agent principles](README.md).
