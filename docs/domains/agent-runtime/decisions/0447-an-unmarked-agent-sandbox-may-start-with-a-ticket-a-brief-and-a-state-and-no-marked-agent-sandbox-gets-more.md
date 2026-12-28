---
status: accepted
summary: Behind the flag agent-runtime.start-with-work, which is off in each environment, a start of an unmarked agent sandbox may take a ticket, a brief and a state and write them into three files of the new sandbox. No marked agent sandbox gets a new route, and the first ticket of a marked one keeps its rules.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0447: an unmarked agent sandbox may start with a ticket, a brief and a state, and no marked agent sandbox gets more

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Does not weaken:

- [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md). This record changes nothing that [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md) says.

Refines, for an unmarked agent sandbox only:

- [While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md). This record adds no start of an agent sandbox with no mark.

Reads with:

- [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md). Its rule that a task for an agent sandbox without a mark carries no secret applies to the brief and the state.

## Context

An agent client that starts an agent sandbox gives it no work today. It sends a ticket later with `POST .../work`. That route takes a ticket only for a marked agent sandbox, with the sign-in of its one named person. A client that wants a sandbox to begin with a brief, and with the state of an earlier work, needs two calls and a person.

## Decision

Behind the flag `agent-runtime.start-with-work`, which is off in each environment:

1. The start call takes an optional object `work` with three fields:
   - `ticket`: a whole number from 1 to 2147483647.
   - `brief`: text, not blank, at most 32768 bytes in UTF-8.
   - `state`: text, at most 32768 bytes in UTF-8, or absent.
   Each text is also refused when it holds a secret form, and the refusal names the field and never prints the secret.
2. `work` needs `signIn` false. A start with `signIn` true and `work` answers 400 and starts nothing.
3. With the flag off, a new start with `work` answers 400 and names the flag. A repeat gets its stored agent sandbox, as item 6 says. A start without `work` works as before.
4. Before it creates the sandbox, the service reads the ticket as it reads a ticket for ticket work today. When the service cannot read the ticket, it starts no sandbox.
5. The new sandbox gets three files: `~/start/ticket.md` (the title and the body of the ticket), `~/start/brief.md` and `~/start/state.md`. With `state` absent, the state file is empty.
6. A repeat of the start with the same `Idempotency-Key` gives the same agent sandbox and writes no file again. For a repeat whose `work` differs, the service answers with that same sandbox. It does not refuse the repeat.
7. A cluster that cannot write files refuses a start with `work`, and creates nothing. A file that is not written answers 502 with the code `FILES_NOT_WRITTEN`. The answer says whether the start ended the agent sandbox or kept it.
8. The text of the brief and of the state is not written to the service log.

### Why this does not weaken the first ticket of a marked agent sandbox

- The rule of [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md) governs a marked agent sandbox. This record adds no route, no field and no write for a marked one. The service refuses a start with `signIn` true and `work`.
- `POST .../work` keeps its rules. It still takes a ticket only from a person, only for a marked agent sandbox, and only with the sign-in of its named person.
- No text leaves the service. The change adds only text that enters an unmarked agent sandbox at its start. The outbound rule of [The first ticket of a marked agent sandbox is given by its owner and leaves the service only as checked docs files](0425-the-first-ticket-of-a-marked-agent-sandbox-is-given-by-its-owner-and-leaves-the-service-only-as-checked-docs-files.md) still holds: results leave the service only as checked docs files.
- The service writes the files through the command channel of the sandbox, which the start already uses for its installer. It writes no file through a route that a person or another agent client can call.

### The command transcript

The brief and the state are task text. Under its rule that a task for an agent sandbox without a mark carries no secret, [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md) covers them in the transcript of an unmarked agent sandbox.

## Consequences

- An agent client starts a sandbox with its work in one call.
- The brief and the state can reach the transcript of an unmarked agent sandbox, under the rule of [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md) that a task carries no secret.
- A cluster without a file write refuses the start, so the flag is useful only on the substrate.
- The sandbox takes its ticket text from the source of the ticket at start, which needs a read of the ticket at start.

## Stages and proof

1. The flag is off at the merge.
2. The tests pass. A recorded live run on kore-local has the flag on. Then the flag turns on in kore-nonprod.
3. On kore-nonprod, a live run starts one unmarked agent sandbox with the three files. A command in it reads each file.
