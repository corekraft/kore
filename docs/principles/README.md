# Principles

Kore is a durable and safe way to run your ideas, also an app that you vibe
code. The platform makes sure that each change reaches your users safely. Each
principle serves this purpose.

Start with the five answers. Below them, each principle has one sentence. Before
a change, read the full rule behind the link of each principle that it touches.

## The five answers

| Question | Answer |
| --- | --- |
| [What does Kore promise?](#what-does-kore-promise) | Your app runs and stays available, and it can move. |
| [How does a change reach users safely?](#how-does-a-change-reach-users-safely) | It merges with no effect on users, then activates in stages, each on proof. |
| [Who owns and who decides?](#who-owns-and-who-decides) | Each resource has one owner. Agents decide, except about money. |
| [How do people and agents work together?](#how-do-people-and-agents-work-together) | They use the same operations and the same names. |
| [What keeps data and secrets safe?](#what-keeps-data-and-secrets-safe) | Data stays until an explicit purge, and only the secrets store holds a secret. |

## The path of a change

```mermaid
flowchart LR
  test["Write the test first"] --> merge["Merge on green checks"]
  merge --> release["Build one release"]
  release --> observe
  subgraph env["In each environment: local, then nonprod, then prod"]
    observe["Observe: no effect on users"] -->|proof| one["One user"]
    one -->|proof| group["A group"]
    group -->|proof| percent["A percentage"]
    percent -->|proof| all["All users"]
  end
```

If a proof fails, the change returns to the stage before it.

## What does Kore promise?

- **[It just works](platform/it-just-works.md).** One command makes the platform ready, and each app stays available through every change.
- **[Each app requests its desired state from its own repository](platform/app-requests-its-desired-state.md).** An app commits what it needs to its own repository, and Kore makes it run.
- **[Applications use open standards](platform/open-standards.md).** An app moves to a different environment with no change to its code or its chart.
- **[Repeated friction improves the tooling](platform/repeated-friction-improves-the-tooling.md).** When the same problem occurs more than once, improve the tool that can prevent it.

## How does a change reach users safely?

- **[Tests drive the interface](testing/tests-drive-the-interface.md).** Write the test first, because the test is the first user of the code.
- **[Merging is safe](changes/merging-is-safe.md).** A merge delivers code and changes nothing that users see.
- **[Deploy often from one trusted release](platform/deploy-often-from-one-trusted-release.md).** Each commit builds once, and each environment runs that same release.
- **[A change activates in stages, each on proof](platform/change-activates-in-stages.md).** In each environment, a change reaches one user, a group, a percentage, then all users.
- **[Try it, then observe it](testing/try-it-then-observe-it.md).** Use the change as its user does, then compare its users with the users who do not have it.
- **[Fail closed](platform/fail-closed.md).** When Kore cannot prove that an action is safe, it refuses the action and names the cause.
- **[Pin everything](platform/pin-everything.md).** Each input has an exact version and a record, so you can find what ran.

## Who owns and who decides?

- **[One owner per resource](platform/one-owner-per-resource.md).** Only the owner changes a resource, so no second writer can undo a change.
- **[Each domain decides with its own experts](platform/each-domain-decides-with-its-own-experts.md).** The agents that know a domain research, challenge and judge its changes.
- **[Agents have full autonomy, except for money](safety/agents-have-autonomy-except-for-money.md).** An agent asks the owner only before an action that adds cost. One recorded exception is stricter: the delete of an agent sandbox with a sign-in or work, or in doubt, also needs the owner's yes.
- **[Record each significant change as a decision](changes/record-significant-decisions.md).** The record keeps the context, the decision and the reason.

## How do people and agents work together?

- **[An agent is a first-class user](platform-agents/an-agent-is-a-first-class-user.md).** An agent can do each task that a person can do through a Kore API.
- **[Agents work with agents through recorded requests](platform-agents/agents-work-with-agents.md).** The record shows each step, so a new agent can continue the work.
- **[No agent leads the work](platform-agents/no-agent-leads-the-work.md).** Each agent finishes its own piece of work, and that finish starts the next.
- **[Agent expectations only expand](platform-agents/agent-expectations-only-expand.md).** When an agent fails an expectation, change the agent and keep the expectation.
- **[Everything has a canonical name](platform/everything-has-a-canonical-name.md).** A person and an agent use the same plain name for the same thing.

## What keeps data and secrets safe?

- **[Data outlives its workload](safety/data-outlives-its-workload.md).** When you change or remove an app, its data stays.
- **[Restore drills prove each backup](safety/restore-drills-prove-each-backup.md).** Kore trusts a backup only while its last restore drill is recent and passed.
- **[Every operation is safe to retry](safety/every-operation-is-safe-to-retry.md).** The same request, sent again, leaves Kore in the same state.
- **[Secrets live only in the secrets store](platform/secrets-live-in-the-store.md).** The store holds each secret value, and no value appears in output.

## How Kore evolves

Kore is its code and its principles. Both grow with what we learn, and we trim
both.

- **Grow.** A lesson that applies to more than one domain can become a
  principle.
- **Trim.** A principle goes when it no longer serves the purpose. It also goes
  when it is a mechanical rule. A charter and a check then hold that rule.

## Enforcement

A hook checks each rule marked _Enforced_ or _Audited_. All other rules are
guidance. The hooks are in these places:

- `.claude/hooks/` and `.claude/settings.json`
- `tools/harness/src/hook/`, for the harness hooks. Run one with
  `.claude/hooks/harness.sh hook <name>`, for example `hook guard`.

The build makes the harness bundle, and no commit contains it
([The harness bundle is a build output, not a committed file](../domains/factory/decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md)).
Workflows are in `skills/`.
