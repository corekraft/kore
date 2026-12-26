---
status: accepted
summary: Behind undercurrent.session-end, a session ends eight hours after the time of authentication that Keycloak states, so activity, a restart or a silent return cannot move the end.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0393: A session of the board ends eight hours after the sign-in at Keycloak

Source: [Undercurrent Cockpit Plan](../../../../infra/plans/24-undercurrent-cockpit.md)

Refines: [The golden-path BFF keeps its session and tokens on the server](../../golden-path/decisions/0241-the-golden-path-bff-keeps-its-session-and-tokens-on-the-server.md)

## Context

A session of the board had an idle time of 30 minutes and no upper limit. A
screen that stays open kept its session alive. The app asks Keycloak for nothing
after the sign-in, so a removed user kept the session. The app must fix both before
a second person gets access
([a user can sign out, and a session ends when its user is removed](https://github.com/corekraft/kore/issues/8773)).

## Decision

Behind the flag `undercurrent.session-end`:

- A session ends eight hours after `auth_time`, the time at which the person
  signed in at Keycloak. The idle time stays 30 minutes.
- The sign-in request sends `max_age`, one minute less than eight hours. Keycloak
  then asks for the password again instead of returning an old sign-in.
- A session with no `auth_time` ends at once.
- The check does not read the session on a read that anyone may make. Such a
  read therefore cannot keep an idle session alive.
- The screen signs a person out with a POST to `/api/logout`. The path is under
  `/api` because the gateway sends only that path and the sign-in paths to the
  BFF. The POST needs the CSRF token, so that a foreign page cannot sign a
  person out.
- The BFF posts the ID token to the end session endpoint of Keycloak. Then it
  ends the session of the app. You can thus send again a request that stopped
  between the two. The browser receives no token, as the record above requires,
  and no Keycloak client changes.
- The BFF takes status 200 on this request as the end of the sign-in. Each other
  answer counts as not confirmed. OpenID Connect RP-Initiated Logout does not
  promise this meaning of 200. It is a property of Keycloak, and this is an
  exception to the principle that
  [applications use open standards](../../../principles/platform/open-standards.md).
- The exception holds for the Keycloak version that the test runs. A check keeps
  the version of the test equal to the version of the platform, so a new version
  runs the test first. A different identity provider needs a new decision.
- Before the flag goes on in prod, a sign-out on kore-nonprod shows that the next
  visit asks for the password.
- The browser does not send this request. With the ID token in the address, the
  browser receives a token. Without the token, Keycloak asks the person to
  confirm, and a person who does not confirm stays signed in.
- When Keycloak does not confirm, the BFF still ends the session of the app. The
  screen then says that the sign-in can still be there, and that it ends within
  10 hours. This is `ssoSessionMaxLifespan` of the platform realm in
  [`organization-composition.yaml`](../../../../infra/charts/platform-apis/templates/organization-composition.yaml).
- `/api/whoami` also gives the time that the session has left and the CSRF
  token. This refines the record above, which says that the route gives only the
  sign-in state. The answer still holds no OAuth token, claim or name.

Eight hours is also the time within which a removed or disabled user loses the
session. The age of the app session is not the clock, because a restart or a
silent return to Keycloak starts a new app session.

## Consequences

- A person types the password at least once in eight hours.
- Sign-out also ends the sign-in of the person for the other platform apps,
  because they share one sign-in at Keycloak. The screen says so.
- A sign-in that the person made earlier for another platform app counts. The
  board session then ends earlier than eight hours after the board opened.
- To end the sessions of one person sooner, an operator follows the steps in the
  [app README](../../../../apps/undercurrent/README.md), section Sessions.
