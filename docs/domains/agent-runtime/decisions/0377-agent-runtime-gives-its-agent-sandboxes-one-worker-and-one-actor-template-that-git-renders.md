---
status: accepted
summary: The platform chart gives agent-runtime one worker pool with room for one agent sandbox, one actor template named after its content with no environment value and no volume, and an access policy in which agent-runtime is the only editor; the readiness check of the platform component covers the pool.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0377: agent-runtime gives its agent sandboxes one worker and one actor template that git renders

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines:

- [agent-runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)

## Context

In Agent Substrate, an actor is one agent sandbox. It starts from an actor
template, on a worker of a worker pool. An atespace holds the templates and the
actors, and an access policy says who can use it. A golden build starts one
actor from a new template and keeps its snapshot. Each later actor of that
template starts from that snapshot.

The record that adopts Agent Substrate does not say how many workers there are,
who writes the template or who can use the atespace.

## Decision

1. The chart renders one worker pool, `agent-runtime`, in the namespace
   `agent-sandbox-workers`. It has one replica with the gVisor class. The pool
   holds one agent sandbox of 2 CPUs and 2 GiB.
2. A golden build uses the same place as a sandbox. So a golden build and a
   sandbox never run at the same time. The setup Job makes no new template
   while the atespace holds a sandbox.
3. Git renders the actor template. Its name is `sandbox-` and 12 characters of
   the digest of its content. A change makes a new template with a new name.
   Nobody changes a template in place.
4. The template holds no environment value and no volume. Each sandbox starts
   from the golden snapshot, so a value there would reach each sandbox. The
   sandbox runs as user 1000 with no capability.
5. The sandbox image comes from its own repository, or from one mirror of it
   that the environment names. A digest pins it. The chart refuses each
   other value.
6. The access policy of the atespace has one editor, `agent-runtime`, and no
   owner. The egress gateway and the reader of the template are viewers.
7. The setup Job makes the atespace, the access policy and the actor
   template. It is a Helm hook, and the chart renders it only while
   `apiServer.bootstrapOwners` names it. The chart default names nobody. So the
   Job has a right only while git gives it one. Each run sets a changed access
   policy back to git.
8. The readiness check of the component covers the worker pool. It waits for
   the Deployment of the pool, and a pool with no available worker is not ready.
   Without this check, a worker that cannot start leaves the component ready,
   and nothing names the cause.

## Alternatives

- Give the pool more workers. A golden build could then run beside a sandbox
  that holds a sign-in.
- Let the service make the template at run time. Git then does not hold the
  image and the settings that each sandbox starts from.
- Give the template a version number. A person must remember to raise it.

## Consequences

- One agent sandbox runs at a time. A second sandbox needs a new decision.
- A change of the image needs a golden build. First delete each sandbox, only
  as the step of the image change that lists and deletes each agent sandbox
  says. The image change is in
  [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md).
- Only the setup Job brings a later change of the image to Substrate. For each
  change, the environment names the setup account for one day. The image change in
  [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md)
  gives the steps. Its conditions are:
  - The flag `agent-runtime.sandbox-api` is off.
  - No actor is in the atespace, checked immediately before.
  - One pull request names the account and the image together. It holds, with
    its full head, a recorded decision on the exact list of agent sandboxes. The
    decision goes by the way of
    [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md):
    the advisor, or a brief with a challenger. For each sandbox with a sign-in
    or work, or in doubt, on that list, the decision is the owner's yes that
    names it, through owner-main. The record of the image change holds this exception, its reason
    and the rules for when a sandbox has work.
  - The golden digest of the new template is in the record and verified.
  - The next pull request takes the account out on the same day, also when the
    Job failed.
  - The writes of the golden store are open only for that day.
  - No marked sandbox starts before checks show that the store pod mounts
    the closed identities file and that Substrate refuses the account.
- Old templates stay, because the setup Job deletes none.
