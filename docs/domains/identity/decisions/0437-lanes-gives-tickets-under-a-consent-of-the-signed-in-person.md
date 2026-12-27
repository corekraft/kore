---
status: accepted
summary: Lanes gives tickets to agent-runtime and takes their results as itself, under a consent of the person for one queue, until an end time and for a set number of tickets; the first form of the consent is configuration, and no token of the person is kept.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0437: Lanes gives tickets under a consent of the signed-in person

Refines:

- [Agents have their own identity for each role and act for a person only by token exchange](0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md), agents have their own identity and act for a person only by token exchange
- [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md), an agent client with the audience agent-runtime has standard token exchange off
- [One named person opens the terminal of a marked agent sandbox](../../agent-runtime/decisions/0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md). Lanes gives tickets while the person is away.
- [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](../../agent-runtime/decisions/0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md). Lanes gives tickets while the person is away.

Source: [docs(identity): record the consent under which Lanes gives tickets](https://github.com/corekraft/kore/issues/9495)

## Context

The owner decided on 2026-12-27 that Lanes gives several tickets in a row, for up to 7 days and 25 tickets. Then Lanes asks again. Today only the person who signed in gives work to a marked agent sandbox. No agent client can give it.

[Agents have their own identity for each role and act for a person only by token exchange](0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md) lets an agent carry a person only by token exchange. [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md) turns the exchange off for the audience agent-runtime. An exchange also needs a live token of the person. So it cannot cover work that goes on after the person leaves. To keep a token of the person for that would put a new secret at rest.

## Decision

### Lanes calls as itself

The Lanes service has its own client. It proves who it is with the ServiceAccount token of its pod. Its access token lives 5 minutes and has the audience agent-runtime. The token carries no person. Token exchange stays off.

### The consent

The consent is a standing permit for one queue. It also covers tickets that enter the queue later. It holds these fields:

- a consent number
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

A later step lets the person give and revoke the consent by a call, with their own token of the client kore-terminal. No page of Lanes is part of it, and no agent client can make that call.

### What the consent covers

The consent covers three calls of the Lanes client:

1. Give a ticket.
2. Read the state of a ticket that Lanes gave under this consent.
3. Take its result.

It covers nothing else. Lanes can take the result of an accepted ticket after the end time of the consent.

### agent-runtime checks each give

agent-runtime accepts a ticket from the Lanes client only when all of these are true:

1. A consent exists, its start time is past and its end time is not past.
2. The ticket has the label of the queue. Only named accounts may set that label.
   The check of who set the label is a later step.
3. The text of the ticket did not change after the pick. The pick is the moment when Lanes chooses the ticket. Lanes keeps the sum of that text. It sends the sum with the give. agent-runtime refuses the give when the text differs then.
4. The number of accepted gives is below the highest number.
5. The sandbox belongs to the person of the consent, and that person signed in there.
6. Each check of a ticket of today passes, also the check of the ticket author and the refusals on files.

One failed check refuses the call with its own code, and no work starts.

At the give, the service reads the ticket one time: title, body and labels. The label check uses that answer. A later change of a label does nothing.

The sum is SHA-256, written as lower-case hexadecimal. Its input is the title, one newline and the body, as GitHub returns them, in UTF-8. A ticket with no body has an empty body. Nothing changes the line ends.

### The count

agent-runtime keeps the one count that decides: the accepted gives of the Lanes client under one consent number. It keeps the count in a file on its volume, and writes it in one locked step with the work record. It runs as one replica. Lanes keeps a second count of its own.

The service makes the count file for a new consent number only within 60 minutes after the start time of the consent. After that, a missing file refuses each give under that number, for ever.

A repeated request id does not count twice. A new give of the same ticket, for example after a red run, counts again.

### Revoke and stop

The person can revoke the consent at any time. The fast stop is the Keycloak client of Lanes: a person with admin rights turns it off in the console. This takes about a minute. An old token works for 5 minutes at most. This is a recorded exception to one owner for each resource. The reason: the console stops faster than git. The git change that turns the client off must follow. Then the consent leaves the configuration.

A flag controls the whole function and is the second way to stop. It is off. owner-main lets it on in kore-nonprod, on the yes of the owner of 2026-12-27. Each other environment needs a new yes of the owner.

After a revoke, agent-runtime refuses each call of Lanes. A ticket that already runs goes to its end. The person can read its state and take its result with their own call. This frees the sandbox. A call that ends the sandbox at once is a later step.

### What the service writes

For each accepted ticket, agent-runtime records the Lanes client, the consent number, the ticket, the sandbox and the time. It also stores the sum of the ticket text at the give, and the record shows it. No log line and no answer names the person.

### What is not kept

Kore keeps no token and no refresh token of the person. The consent is a record, not a credential. It gives nothing to a caller without the identity of Lanes. This record says nothing about the Claude sign-in. [The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox](../../agent-runtime/decisions/0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md) covers it.

## What two records change

In [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](../../agent-runtime/decisions/0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md):

- "No agent client can give the work": the Lanes client can give it under a consent.
- The owner takes the result. The Lanes client can also take it, for tickets that it gave.
- That record says that a refusal of a ticket of another product comes back before an agent client gives work. The answer here: one queue is one product.
- A ticket that waits on a question ends as not done, with the question text. Nobody built this yet, and it must work before a ticket runs without the person.

In [One named person opens the terminal of a marked agent sandbox](../../agent-runtime/decisions/0403-one-named-person-opens-the-terminal-of-a-marked-agent-sandbox.md): the person has no other right. The first form adds no call of the person. The later call to give or revoke a consent, and the call that ends a sandbox, each need a change of that record.

## Consequences

- There is a second way to act for a person, beside token exchange. It holds for three calls of one service, and the service checks it. No token shows the person.
- [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md) stays: the exchange stays off. That record says that such a client acts for no person, and asks a new decision for one that does. This record is that decision, for the Lanes client only.
- The view sign-in of Lanes is not needed.

## Risks and limits

- The first form does not prove that the person gave the consent. It rests on the yes of the owner and on the line of owner-main for the file.
- A change of the ticket text before the pick passes the check. The person does not read each ticket.
- Lanes sends the sum of the pick itself. So the check stops a change between pick and give. It does not guard against a faulty Lanes service.
- The check of who set the label is a later step.
- If an administrator disables the person in the realm, agent-runtime does not see it. The end time limits this, and it can now be 7 days.
- A running ticket goes on after a revoke.

## Conditions of the turn-on

The flag goes on only when each of these holds:

- agent-runtime refuses a code ticket that changes the consent file, and a test shows it.
- A ticket that waits on a question ends as not done, with the question text.
- A live run shows that agent-runtime refuses the 26th give.
- One test turned the Keycloak client of Lanes off.
