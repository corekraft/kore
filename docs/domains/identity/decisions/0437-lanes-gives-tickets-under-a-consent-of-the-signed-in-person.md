---
status: accepted
summary: Lanes gives tickets to agent-runtime and takes their results as itself, under a consent of the person for one queue and one sandbox, until an end time and for a set number of tickets; the first form of the consent is configuration, and no token of the person is kept.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0437: Lanes gives tickets under a consent of the signed-in person

Refines:

- [Agents have their own identity for each role and act for a person only by token exchange](0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md), agents have their own identity and act for a person only by token exchange
- [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md), an agent client with the audience agent-runtime has standard token exchange off
- [One named person opens the terminal of a marked agent sandbox](../../agent-runtime/decisions/0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md). Lanes gives tickets while the person is away.
- [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](../../agent-runtime/decisions/0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md). Lanes gives tickets while the person is away.
- [agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](../../agent-runtime/decisions/0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md). A ticket that Lanes gives changes three of its rules.

Source: [docs(identity): record the consent under which Lanes gives tickets](https://github.com/corekraft/kore/issues/9495)

## Context

The owner decided on 2026-12-27 that Lanes gives several tickets in a row, for up to 7 days and 25 tickets. Then Lanes asks again. Today only the person who signed in gives work to a marked agent sandbox. No agent client can give it.

[Agents have their own identity for each role and act for a person only by token exchange](0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md) lets an agent carry a person only by token exchange. [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md) turns the exchange off for the audience agent-runtime. An exchange also needs a live token of the person. So it cannot cover work that goes on after the person leaves. To keep a token of the person for that would put a new secret at rest.

## Decision

### Lanes calls as itself

The Lanes service has its own client. It proves who it is with the ServiceAccount token of its pod. See [feat(identity): the platform realm gives the Lanes service a client for agent-runtime, off](https://github.com/corekraft/kore/issues/9393).

Before the service runs in the cluster, a program on the agent runner host gives the work. It calls with the lane client of [feat(identity): nonprod declares the lane client of agent-runtime, off by default](https://github.com/corekraft/kore/issues/9351). That client has a secret on that host.

A consent names each client that may give under it, by its exact client id. Today that is `agent-nonprod-lane`, the client of the program on the host. A consent names the client of the Lanes service only when the service itself gives work.

This record calls each client that the consent names a Lanes client. agent-runtime refuses a client that the consent does not name. The access token of each lives 5 minutes and has the audience agent-runtime. The token carries no person. Token exchange stays off.

### The consent

The consent is a standing permit for one queue. It also covers tickets that enter the queue later. It holds these fields:

- a consent number
- each client that may give, by its exact client id
- one sandbox
- one queue
- a start time
- an end time
- the highest number of tickets

The person of the consent is the one named person of [One named person opens the terminal of a marked agent sandbox](../../agent-runtime/decisions/0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md). The consent names no other person.

A consent normally runs for 24 hours and 10 tickets. The end time is at most 7 days after the start time, and not after the end of the sign-in in the sandbox. The number is at most 25. agent-runtime refuses a higher value.

At the end time, or at the highest number, Lanes stops. It gives more tickets only after a new consent.

### The first form is configuration

The consent is a file in the configuration of agent-runtime. With no consent in it, agent-runtime refuses each work call of Lanes. Only a change that owner-main lets in can change this file. A code ticket cannot change it: agent-runtime refuses such a result.

The yes of the owner of 2026-12-27 is the basis of the first consent. It is not the consent itself. The first consent enters the file only when Lanes really starts.

The first form has one call of the person: the call that stops a consent. A later step lets the person give a consent by a call, with their own token of the client kore-terminal. No page of Lanes is part of either call, and no agent client can make them.

### What the consent covers

The consent covers three calls of a Lanes client:

1. Give a ticket.
2. Read the state of a ticket that Lanes gave under this consent.
3. Take its result.

It covers nothing else.

With no consent, neither client reaches a sandbox of a person. With a consent, a Lanes client reaches only the one sandbox that the consent names. It can give tickets there only up to the highest number, and only until the end time. Each ticket is an issue of the repository corekraft/kore. Lanes can take the result of an accepted ticket after the end time of the consent.

### agent-runtime checks each give

agent-runtime accepts a ticket from a client only when all of these are true:

1. A consent exists that names this client, its start time is past and its end time is not past.
2. The ticket is an issue of corekraft/kore and has the label of the queue. Only named accounts may set that label.
   The check of who set the label is a later step.
3. The text of the ticket did not change after the pick. The pick is the moment when Lanes chooses the ticket. Lanes keeps the sum of that text. It sends the sum with the give. agent-runtime refuses the give when the text differs then.
4. The number of accepted gives is below the highest number.
5. The sandbox is the one that the consent names. It belongs to the person of the consent, and that person signed in there.
6. Each check of a ticket of today passes, also the check of the ticket author and the refusals on files.

One failed check refuses the call with its own code, and no work starts.

At the give, the service reads the ticket one time: title, body and labels. The label check uses that answer. A later change of a label does nothing.

The sum is SHA-256, written as lower-case hexadecimal. Its input is the title, one newline and the body, as GitHub returns them, in UTF-8. A ticket with no body has an empty body. Nothing changes the line ends.

### The count

agent-runtime keeps the one count that decides: all accepted gives under one consent number, whichever Lanes client calls. It keeps the count in a file on its volume, and writes it in one locked step with the work record. It runs as one replica. The Lanes service keeps a second count of its own. The program on the host keeps none.

The count, the end time and the stop belong to the consent, not to a client. All named clients share the one count. A change from one client to another makes no new count. A new consent number needs a new yes of the owner.

The service makes the count file for a new consent number only within 60 minutes after the start time of the consent. After that, a missing file refuses each give under that number, for ever.

A repeated request id does not count twice. A new give of a ticket that the consent already gave starts no work and counts nothing: the answer is the state that the sandbox holds for it.

The rule counts one ticket once, so that one ticket cannot spend several of the tickets of the consent. The sandbox keeps one record per ticket, so a repeated give gets that record and starts no second run.

A run that ends red (its state is refused, or failed with a code other than WORK_NOT_STARTED) does not run again under its own ticket number. A give of that number returns the red state. To go on, the person to whom the sandbox belongs closes the red ticket with the close route of the sandbox, which needs the flag agent-runtime.ticket-work-repeat. Then the client gives another ticket of the queue under the same consent, and that give counts. With the flag off, the red run stays in the sandbox.

### Revoke and stop

The person can revoke a consent at any time.

The stop is a call to agent-runtime with the consent number. The person makes it with their own sign-in, with a token of the client kore-terminal. No agent client can make it, and so no Lanes client can make it.

The call can only stop. No call makes, widens, extends or restarts a consent. A new consent has a new number, and it enters through a change of the file.

The stop takes effect at the next call. From then on agent-runtime refuses every call of each Lanes client under that number, also with a token that is still valid.

The service keeps the stop in its own file, `<number>.stop.json`, and also marks it in the count file of that number as `stopped`. The service writes and syncs the stop file first, then sets the mark, and it makes the count file when that file is missing. The service writes and syncs the stop before it answers stopped. A stop refuses every call of each Lanes client under that number: the give, the state and the result. Each call refuses while either the stop file or the mark stands, so a lost stop file alone does not open the consent again, and a lost mark alone does not either. A file that cannot be checked refuses each call. A restart keeps the stop.

The call needs no merge. It needs a token of the person. With Keycloak down, the person gets no new token. Then only a token that the person still holds works, for at most 5 minutes, and only while the service can check it.

A ticket that already runs goes to its end. The stop does not cut it, and Lanes can no longer read or take it. The person has the terminal of that sandbox and ends the work there: they interrupt Claude Code or sign out. The person can also read the state and take the result with their own call, which frees the sandbox. The person gets no call that deletes a sandbox.

A full stop has this order:

1. The person makes the stop call. This step alone holds, and the person needs no other step.
2. A person with admin rights turns the Keycloak client of each Lanes client off in the console, and tells owner-main.
3. owner-main has the program that gives work for Lanes stopped at once.
4. A change in git turns the flag `agent-runtime.ticket-work-lanes` off, or sets `disabled: true` on each Lanes client.
5. owner-main looks at the console state again until that change is live.

The console step alone does not hold. The provider of the platform checks each client every 10 minutes by default. So the next check can turn the client on again right after the click. We read this in the source of provider-keycloak v3.2.3, not on a cluster.

Keycloak gives no new token while the client is off, and an old token lives 5 minutes at most. The console step is a recorded exception to one owner for each resource. The reason: it works in about a minute and needs no merge.

The flag `agent-runtime.ticket-work-lanes` controls the calls of Lanes. It is off. With this flag off, agent-runtime refuses each call of Lanes. The flag `agent-runtime.ticket-work` stops all ticket work. owner-main lets the flag on in kore-nonprod, on the yes of the owner of 2026-12-27. Each other environment needs a new yes of the owner. Outside kore-local the flag stays off until both later steps, the check of who set the queue label and "end not after the sign-in end", are in the code, each with a test.

### What the service writes

For each accepted ticket, agent-runtime records the Lanes client, the consent number, the ticket, the sandbox and the time. It also stores the sum of the ticket text at the give, and the record shows it. No log line and no answer names the person.

### What is not kept

Kore keeps no token and no refresh token of the person. The consent is a record, not a credential. It gives nothing to a caller without the identity of a Lanes client. This record says nothing about the Claude sign-in. [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](../../agent-runtime/decisions/0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md) covers it.

## What three records change

In [agent-runtime does all of GitHub for a marked agent sandbox, and a result reaches kore only after a reader accepts it](../../agent-runtime/decisions/0360-agent-runtime-does-all-of-github-for-a-marked-agent-sandbox-and-a-result-reaches-kore-only-after-a-reader-accepts-it.md), for a ticket that Lanes gives:

- "Its body holds only the number of the ticket": the give of Lanes also sends the sum of the ticket text.
- "The same number again does not start the work again": a new give of the same ticket starts no work and counts nothing, with any request id.
- "The service writes only to a private holding repository": the service writes nothing to GitHub for this result. Lanes takes it, and a reader still reads it before anything is public.

In [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](../../agent-runtime/decisions/0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md):

- "No agent client can give the work": a Lanes client can give it under a consent.
- "One ticket for each sandbox": a consent allows up to 25 tickets. That record names the condition: a new sign-in for each ticket costs the person too much time.
- The owner takes the result. A Lanes client can also take it, for tickets that it gave.
- A holding repository and a GitHub App: that record asks for them before a result leaves the service without a copy by a person. This record replaces that line for a Lanes client. Lanes takes the result with no copy by a person. The service writes nothing to GitHub, and a reader reads the result before anything is public.
- No key exception and no new token before an agent client gives work: the Lanes service has no stored secret. The lane client has one. The program on the host starts only after these two are on main:
  - [docs(identity): record that the lane client secret may sit on the agent runner host until 2027-01-31](https://github.com/corekraft/kore/pull/9394)
  - [feat(agent-runtime): the runner holds the client secret under one recorded exception and hands out only short access tokens, off by default](https://github.com/corekraft/kore/pull/8514)
- The files of a result: a ticket of Lanes brings out the same files as a ticket of the person. Today these are Markdown files below `docs/`. With the flag `ticket-work-paths` on, they are the files that the ticket names, in the narrow allowed forms.
- That record says that a refusal of a ticket of another product comes back before an agent client gives work. The answer here: one queue is one product.
- A ticket that waits on a question ends as not done, with the question text. Nobody built this yet, and it must work before a ticket runs without the person.

In [One named person opens the terminal of a marked agent sandbox](../../agent-runtime/decisions/0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md): the person has no other right. This record gives one more right: a call that only stops a consent. The later call to give a consent needs a further change of that record.

## Consequences

- There is a second way to act for a person, beside token exchange. It holds for three calls of one service, and the service checks it. No token shows the person.
- [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md) stays: the exchange stays off. That record says that such a client acts for no person, and asks a new decision for one that does. This record is that decision, for a client that a consent names, and only under that consent.
- The person has one new call: the stop of a consent.
- The view sign-in of Lanes is not needed.

## Risks and limits

- The first form does not prove that the person gave the consent. It rests on the yes of the owner and on the line of owner-main for the file.
- A change of the ticket text before the pick passes the check. The person does not read each ticket.
- Lanes sends the sum of the pick itself. So the check stops a change between pick and give. It does not guard against a faulty Lanes service.
- The check of who set the label is a later step.
- If an administrator disables the person in the realm, agent-runtime does not see it. The end time limits this, and it can now be 7 days.
- A running ticket goes on after a revoke.
- With Keycloak down, the person cannot get a new token for the stop call.
- The lane client has a stored secret. A person who gets it can give tickets to the named sandbox and read the results, while the consent runs.

## Conditions of the turn-on

The flag goes on only when each of these holds:

- agent-runtime refuses a code ticket that changes the consent file, and a test shows it.
- A ticket that waits on a question ends as not done, with the question text.
- A test shows that agent-runtime refuses a give with no consent, and a give to another sandbox than the named one.
- A test gives with two clients under one number, and agent-runtime refuses the 26th give, whichever client calls.
- A test shows that agent-runtime refuses a client that the consent does not name.
- A test shows that after the stop agent-runtime refuses both clients.
- Outside kore-local, the later step "the check of who set the queue label" is in the code, with a test. Until then, the queue label is not checked for its setter.
- Outside kore-local, the later step "end not after the sign-in end" is in the code, with a test. Until then, a consent can end after the sign-in of the person in the agent sandbox that it names.
- A live run on kore-local shows that agent-runtime refuses the 26th give.
- A live run on kore-local shows the stop: after it, agent-runtime refuses a give with a token from before the stop.
- One test turned the Keycloak client of each Lanes client off.
