---
status: accepted
scope: platform
summary: A passing test is not proof. An agent in an agent sandbox runs the application as an inside user and an outside user, and an app flag stage advances as soon as that runtime proof is recorded, with no 24-hour minimum and no treated and control comparison as a gate.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0319: A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison

Source: [`docs/principles/testing/try-it-then-observe-it.md` § Try it, then observe it](../principles/testing/try-it-then-observe-it.md#try-it-then-observe-it)

Refines: [A staged app flag reaches users in four stages and a canary that splits traffic stays refused](../domains/app-flags/decisions/0284-a-staged-app-flag-reaches-users-in-four-stages-and-a-canary-that-splits-traffic-stays-refused.md), [A staged flag advances only on a stage record and a return needs a return record](../domains/evidence-activation/decisions/0288-a-staged-flag-advances-only-on-a-stage-record-and-a-return-needs-a-return-record.md) and [Feature flagging is a service with an API and database tables](../domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)

## Context

A change passes its tests and still fails for its user. The tests do not run
the application as that user. Try it asked for a run of the application, but a
session ran it on a shared host and pasted a screenshot. Nothing declared which
user the run proves, and nothing proved that the change left other users alone.

The stages of a staged app flag waited on two other gates. Each stage lasted at
least 24 hours. A comparison of the treated users with the control group set the
verdict, and stage 4 stayed closed until a per-user source of measures exists.
That source does not exist. The wait and the closed stage are friction, and
neither shows that the change works for its user.

The agent runtime now gives each agent a throwaway agent sandbox
([Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md)).
An agent can run the application there with a browser, as a person or as an
agent.

## Decision

- **A runtime proof proves a change.** An agent in an agent sandbox uses the
  change in the running application as its user does. The user is a person in a
  browser or an agent through the API or the CLI. A passing test is not proof.
- **Two identities.** Each runtime proof uses one test identity inside the
  audience and one outside it. At the all-users stage, the inside identity is
  the one that was outside at the percentage stage.
- **The ticket declares it.** Each ticket with a runtime effect has a Runtime
  proof section. The section names the kind of user, the two identities, the
  environment, the action and the expected result. Ticket review returns a ticket without it.
- **The pull request carries it.** The writer posts the runtime proof before the
  merge in a comment with `gh pr comment --attach`. The comment links the
  sandbox archive and attaches one screenshot for each identity, or the output
  for an agent identity. The writer attaches a video only when a screenshot
  cannot show the result.
- **The judge checks the intent.** The judge reads the ticket, its intent and
  the proof, and sends back a proof that does not show the intent, with the
  category `intent-mismatch`. It can ask the product envoy through a recorded
  request.
- **A stage advances on its runtime proof.** Each stage, in each environment,
  prod included, records a runtime proof against the deployed build. The next
  stage starts when an agent records that proof. No minimum time applies. The treated
  and control comparison does not hold a stage, and stage 4 does not wait for a
  per-user source of measures.
- **The archive link is the check.** A reader checks a runtime proof through the
  link to its sandbox archive. A signed record and a replay by the judge are
  later steps.

## Consequences

- The 24-hour minimum ends. It ends in the staged flag decision, in the stage
  record decision and in the refusal `STAGE_TOO_SHORT` of the flag service
  decision. The 7-day maximum stays.
- The stage record still holds the counts of the treated users and the control
  group, as information. Its verdict comes from the runtime proof. The hard
  rules, the sample ratio check and the statistical test no longer decide the
  verdict. The least time of 8 days for one flag ends.
- The rule against anomalies between the treated users and the control group
  leaves the principle. A later decision can bring it back.
- The agent runtime gives each agent sandbox a browser and a proof grant. The
  grant reaches the application address and the sign-in provider. The agent
  runtime also gives temporary test users and test agents in each environment,
  prod included. Credentials stay outside the
  sandbox.
- Until the agent runtime can make a runtime proof, a change uses the earlier
  Try it, a screenshot from the running host. The checks in ticket review and
  in the judge turn on behind a flag when the agent runtime can make the proof.
