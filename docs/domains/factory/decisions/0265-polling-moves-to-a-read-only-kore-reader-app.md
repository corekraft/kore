---
status: accepted
summary: Polling moves from the owner's login to a read-only kore-reader GitHub App with its own API limit; commits, pull requests and judge actions keep their identities, and no role gets the reader token yet.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0265: Polling moves to a read-only kore-reader App

Source: the owner's decision of 2026-12-12.

Extends: [Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)

## Context

Every agent polls GitHub with the owner's login. All lanes share the one API
call limit of that login, so polling by many lanes can use up the calls that
land work. Commits and pull requests must stay under the owner, because a squash
commit on main credits the owner
([Writer panes act as the owner and the judge is an App](0122-writer-panes-act-as-the-owner-and-the-judge-is-an-app.md)).
The owner decided that polling moves to an App with its own limit.

## Decision

- A fourth GitHub App, `kore-reader`, is installed on `corekraft/kore` and
  `corekraft/undercurrent` only. It has read permissions only: contents,
  pull requests, issues, checks, actions, commit statuses and metadata. It has
  no write permission.
- Its three keychain items are `kore.reader.app-id`,
  `kore.reader.installation-id` and `kore.reader.private-key`. The owner creates
  them with the identities wizard's reader mode. They travel to kore-agents with
  the agent identities, and they never go to the judge host.
- No role receives this token in this record. The agent role named `reader` in
  `.claude/agents` is unrelated and gets no token.
- Commits, pull requests and pushes keep the owner's login. The `kore-judge` App
  keeps approvals and merges. Their authentication does not change.
- Routing polling through this token and renewing it are later changes, each
  with its own record.

## Consequences

- Until a later change routes a poll through the token, the token exists and no
  call uses it, so no lane's behaviour changes.
- The App's API limit is separate from the owner's login limit, so polling moved
  to it no longer shares that limit.
- Any write permission on this App needs a new decision. The App is read only
  by its grant, and the token code requests exactly that grant.
