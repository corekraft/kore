---
status: accepted
summary: One model gateway key of pi may sit as plain text on kore-agent-runner until 2027-01-31, or until these sessions run on agent-runtime, whichever is earlier.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0465: The model gateway key of pi may sit on the agent runner host until 2027-01-31

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a key outside the store only when a recorded exception names it. This record is that exception.

Reminder: [chore(secrets): end or renew the pi gateway key exception before 2027-01-31 (due 2027-01-24)](https://github.com/corekraft/kore/issues/9684). It is due on 2027-01-24.

## Context

Pi runs model sessions on kore-agent-runner. Pi reads its model gateway key from a file. The key is plain text, because pi reads the key from that file.

The owner accepted this record on 2026-12-28. The owner put the key on the host.

## Decision

- **What.** One key of one model gateway. The key serves pi sessions on kore-agent-runner. It opens no system of Kore.
- **Where.** The file `auth.json` of pi on kore-agent-runner, with file mode 600. The key is plain text, because pi reads the key from this file.
- **Limits.** A timer stops all pi sessions at 55 US dollars a day or 180 US dollars in total. The guard of pi refuses each call that names the folder of this file. The guard filters commands. It is not a sandbox. No pi session gets a private file.
- **Who can read it.** These can read `auth.json`. Root on the host. Each process of the account that runs the pi sessions. Each process that can get root. The administrator of the computer that runs the host.
- **Until.** 2027-01-31, or the day these sessions run on agent-runtime. The earlier one counts. After that day, the owner must make a new decision.
- **Leak.** A person revokes the key at the gateway first. Then a person puts a new key on the host. No key goes into git, a log, a message or a ticket.
- **What replaces it.** The secrets store gives the key to the gateway path of agent-runtime.

## Consequences

- While this record holds, the key is outside [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). This record covers only the key, the file and the host named above. Any other copy, reader or use is a violation.
