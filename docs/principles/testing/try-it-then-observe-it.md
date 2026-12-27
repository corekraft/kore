# Try it, then observe it

A passing test is not proof that a change works. A **runtime proof** is that
proof. Kore tests each change in two phases, and each phase ends on a runtime
proof. This applies to Kore, to each app that Kore hosts and to each agent.
Automated tests run before both phases and replace neither.

## The runtime proof

An agent runs the application in an
[agent sandbox](../../domains/agent-runtime/GLOSSARY.md) and uses the change as
its user does. The user is a person or an agent. Both are first-class users. A
person uses the screen in a browser. An agent uses the API or the CLI and reads
the structured output.

Each runtime proof uses two test identities:

- **The inside user** is in the audience of the change. The proof shows that the
  change works for this user.
- **The outside user** is not in the audience. The proof shows that nothing
  changed for this user.

At the all-users stage, each user is inside. The inside user is then the user
that was outside at the percentage stage.

The ticket declares its runtime proof before the work starts. The declaration
names the kind of user, the inside identity, the outside identity, the
environment, the action and the expected result.

The pull request holds the runtime proof in a comment that
`gh pr comment --attach` posts. The comment names the build, the environment,
the two identities, the actions and the result. It links the archive of the
agent sandbox. It attaches one screenshot for each user, or the output for an
agent user. It attaches a video only when a screenshot cannot show the result.
The proof shows only test users and test data.

A change with no runtime effect, for example a change to docs, needs no
runtime proof.

## 1. Try it

The agent that makes the change builds it and runs the application in its own
agent sandbox. It posts the runtime proof on the pull request before the merge.

The judge reads the ticket, its intent and the runtime proof. The judge checks
that the proof shows what the ticket asks for, in the terms of the product and
its domain. The judge can ask the product envoy about the intent through a
recorded request. A proof that does not show the intent sends the change back.

## 2. Observe it

At each rollout stage, in each environment, an agent records a runtime proof
against the deployed build.
[A change activates in stages, each on proof](../platform/change-activates-in-stages.md)
gives the stages. The audience of the stage is the audience of the proof: the
named user, the named group or the percentage of users.

A stage is complete when its runtime proof answers each question:

- Does the change work for the inside user?
- Did nothing change for the outside user?

The next stage starts when an agent records the runtime proof of the stage
before it. No minimum time applies.

**The proof removes ambiguity.** The runtime proof shows what the change does.
A diagram shows what changed and where it sits. The ticket links the runtime
proof and stays open until it holds that link. A ticket closes at the merge
only when the merge itself delivers the outcome, for example a change to docs.

**A restore drill is the test of a backup**
([Restore drills prove each backup](../safety/restore-drills-prove-each-backup.md)).

Part of the [Testing principles](README.md).
