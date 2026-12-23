---
status: accepted
summary: The client secret of one agent client of kore-nonprod can sit in one systemd encrypted credential on kore-agent-runner, where one unit reads it and gives callers only short access tokens, until the review before the second lane moves or 2027-01-31.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0355: The client secret of one agent client on kore-agent-runner is a recorded exception to secrets living only in the store, ending before the second lane moves

Owner-main chose this exception on 2026-12-23. It is a choice of design only. It
does not approve the credential, the access or a change of the host. The request
is
[`feat(agent-runtime): the runner holds the client secret under one recorded exception and hands out only short access tokens, off by default`](https://github.com/corekraft/kore/issues/8462).

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a secret outside the store only when a recorded exception names it. This record is that exception.

## Context

The harness on kore-agent-runner calls the API of agent-runtime in
kore-nonprod. For this, it needs the client secret of one Keycloak client. The
host is outside the cluster, so the platform cannot put the secret into a
workload there.

## Decision

Permit one client secret on kore-agent-runner.

### Scope

- kore-nonprod only.
- One agent client for one role. Its name is `agent-nonprod-<role>`. The access
  request to owner-main names the role.
- Only the audience `agent-runtime`. The client has no other realm role and no
  admin right.
- The role can act only on its own agent sandboxes.
- A token lives 5 minutes.
- Token exchange is off for this client. If it is on, a live test must refuse
  each other exchange.

### The host and the unit

- The unit is `kore-runner-token.service` on kore-agent-runner.
- One unit reads the secret. It reads it from one systemd encrypted credential,
  `agent-runtime-client-secret`.
- The unit gives a caller only the access token, through a local socket. It
  never gives the client secret.
- The program of the unit is off by default. The flag `runner-access-token`
  controls it. The flag is not a security limit, because a session can write the
  file that holds it.
- The unit runs as its own user. No session runs as that user. systemd gives the
  credential to the user of the unit.
- Only root can write the program of the unit and its runtime. The build writes
  the program into a checkout that sessions can write, so the unit does not run
  it from there.
- The unit sets `UMask`, or keeps the socket in a closed directory. The program
  sets the mode of the socket only after it starts to listen.

The unit does not exist yet. The change of the host must make each of these
points true before a person enters the value.

### Who can read it

root on the host, and each process that can get root, can read it.

### Who can ask for a token

Each session on the host that can open the socket can ask for a token. All of
them act as the one client. So each of them can use each agent sandbox of that
client, and also its command route. This record does not separate the lanes of
the host. The review before the second lane decides on that.

### Entry of the value

A person enters the value on the standard input. No agent does this. The
command `systemd-creds encrypt` reads the value from the standard input and
writes the encrypted credential.

### Rotate

1. A person makes a new secret for the client. The person puts it into the store
   through the Secrets API, as
   [`An agent client gets its secret through the Secrets API, and a lane can rotate and delete it`](https://github.com/corekraft/kore/issues/8460)
   describes.
2. The person enters the same value on the host again.
3. The person restarts the unit.
4. Check that Keycloak refuses the old value.

The Secrets API has no route for step 1 now. Until it has one, a leak has one
answer: Revoke.

### Revoke

A removal from git does not end the client. The step that ends it is
`disabled: true` on the client declaration
([`feat(identity): an agent client with the audience has token exchange off, and a switch ends it`](https://github.com/corekraft/kore/issues/8501)).

1. Set `disabled: true` on the client declaration.
2. Stop the unit and delete the encrypted credential.

One revoke test uses this step before the exception comes into use. It gets a
token, sets `disabled: true` and shows that a new token request fails. A token
from before stays valid for 5 minutes at most. The access request holds this
proof. No test ran yet, because no client exists.

### When this exception ends

It ends at the review before the second lane moves to an agent sandbox, or on
2027-01-31, whichever comes first. Then revoke the client. After that date, a
new decision is necessary.

## Consequences

- No real model credential and no real GitHub credential goes behind the
  credential provider because of this access.
- The client, the value and the change of the host come with the access request
  to owner-main. This record makes none of them.
- Git holds no copy of the secret, not even encrypted. No log, argument list or
  environment variable holds it.
- A different reader of the value, or a different use of it, is a violation of
  this record.
