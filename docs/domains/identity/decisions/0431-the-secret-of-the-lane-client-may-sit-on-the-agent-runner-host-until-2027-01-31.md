---
status: accepted
summary: The lane client of kore-nonprod has a recorded exception for its secret on the agent runner host until 2027-01-31 at the latest, and the review of No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner chooses what replaces it.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0431: The secret of the lane client may sit on the agent runner host until 2027-01-31

Refines: [No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](0366-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md).

Source: [feat(identity): nonprod declares the lane client of agent-runtime, off by default](https://github.com/corekraft/kore/issues/9351)

## Context

[No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](0366-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md) permits one temporary client secret for one caller outside the cluster. It keeps the secret in no file, unless owner-main accepts a recorded exception first. The record of [feat(agent-runtime): the runner holds the client secret under one recorded exception and hands out only short access tokens, off by default](https://github.com/corekraft/kore/pull/8514) states how the host holds the secret.

The owner permitted the copy on the agent runner host on 2026-12-27. owner-main decided the throwaway secret of the test on kore-local.

## Decision

- **What.** The client secret of one Keycloak client, `agent-nonprod-lane`, for kore-nonprod. It is never for prod. This record declares that client.
- **Where.** Two places outside the secrets store. One is the agent runner host, in one systemd encrypted credential with file mode 600. The record of [feat(agent-runtime): the runner holds the client secret under one recorded exception and hands out only short access tokens, off by default](https://github.com/corekraft/kore/pull/8514) describes this credential. The other is the Secret `agent-nonprod-lane-oidc` in the cluster.
- **The test on kore-local.** The exception also covers one throwaway secret of this client in the Secret `agent-nonprod-lane-oidc` on kore-local. It works only on that local cluster. A test uses it. The one who runs the test deletes the Secret at its end. On kore-local, the order is: set the flag off, delete the Client object, then delete the Secret.
- **Until when.** Until 2027-01-31, or until the review before the second lane moves to a sandbox. The earlier one counts.
- **Who ends it.** The identity lead ends it: it sets `disabled: true` on the client. A person deletes the credential on the host. The declaration and the Secret in the cluster go too. First take the declaration out of git, then delete the Client object by hand. Then delete the Secret and check that it does not come back.
- **What replaces it.** An identity that needs no stored secret. The review in [No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](0366-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md) chooses between a SPIRE server and a caller inside the cluster.

**Who can read it.** Root on the host, each process that can get root, and the administrator of the computer that runs the host can read the host copy. The administrators of the realm in Keycloak can read the secret too. In the cluster, each identity that Kubernetes lets read Secrets in the namespace `keycloak` can read the Secret, on kore-nonprod and on kore-local.

**Rotation and revoke.** No tested rotation route exists for this secret yet. Until one exists, a leak has one answer: revoke. Set `disabled: true` on the client. A person then deletes the credential on the host. In the cluster, take the declaration out of git and delete the Client object by hand. Then delete the Secret and check that it does not come back. A token from before stays valid for 5 minutes at most.

**The declaration of the lane client.** The lane client is not an entry of `agentClients`. Its declaration has [its own template, in the pull request that renders the client behind a flag that is off](https://github.com/corekraft/kore/pull/9395), with no ExternalSecret. While the Client object exists, the Keycloak provider writes the Secret `agent-nonprod-lane-oidc`, through `writeConnectionSecretToRef`. No ExternalSecret writes it, and no person puts it into the cluster. A person puts only the host copy onto the host.

The secret goes onto the host only when these limits work:

- agent-runtime admits it on three calls only, and refuses each other call.
- A token lives 5 minutes. The only audience is `agent-runtime`.
- An alarm reports a misuse of the client.
- Its tests use a second user.
- The declaration of the client names no secret, and a spec test checks that.
- The client reaches no sandbox of a person through agent-runtime. The only exception is the one sandbox of a consent. [Lanes gives tickets under a consent of the signed-in person](0437-lanes-gives-tickets-under-a-consent-of-the-signed-in-person.md) sets the three calls, the highest number of tickets and the end time.
- A test shows both sides. With no consent, the client reaches no sandbox. With a consent, it reaches only the named one.

A person puts the secret on the host, and only after a go of owner-main. The secret is in no git file, log or message. Each change on kore-nonprod needs a go of owner-main.

## Consequences

- After 2027-01-31, this secret needs a new decision of the owner.
- [chore(identity): the recorded secret exception of the lane client ends on 2027-01-31](https://github.com/corekraft/kore/issues/9350) reminds the identity lead on 2027-01-24.
- This record changes three limits of [No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](0366-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md). The secret does not go through the Secrets API, and no tested rotation route exists for it. A test on kore-local uses a throwaway secret of the client. The reasons: a leak has one answer, revoke, and the exception ends on 2027-01-31 at the latest. The test needs its secret only while it runs. Each other limit stays.
- From the first time this client is on, the platform realm keeps the events of client logins and their errors. It keeps them for 14 days at most. This holds for every client, until a person removes the setting.

## Refinement, 2026-12-30: the realm events switch is set by a reviewed change

A person removes the setting by a reviewed change in git to the switch agentNonprodLaneClient.realmEventsEnabled. The switch is true by default and cannot be false while the client is on.
