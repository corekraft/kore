---
status: active
summary: Each lane gets its own GitHub App, so one lane cannot use up the core calls of the other lanes. Each App has only the permissions its lane needs. Keys stay out of git and reach the harness only through the secrets store. A lane with no App stops before it starts. Documents only: no App is registered or installed, and no host changes.
last-verified: 2026-12-20
---

# GitHub App per Lane Plan

## Purpose

All sessions share one user's budget of 5,000 core API calls each hour. One lane can use the whole budget. Then every other lane gets rate-limit errors. This happened at 22:01Z on 2026-12-19.

Each GitHub App installation has its own rate limit. When each lane has its own App, each lane has its own budget. No lane can lock out another lane.

owner-main orders one App for each lane. This plan sets the design. It answers the seven parts of [docs(factory): the plan for one GitHub App per lane, so no lane can lock out the others](https://github.com/corekraft/kore/issues/7788).

The plan adds no code. It registers no App, installs no App and changes no host. The target cost is 0 dollars. The price is an open point below.

Related work is [feat(factory): the harness commands that read GitHub cost few calls, fail fast on a rate limit and share one budget](https://github.com/corekraft/kore/issues/7757). That work lowers the calls of each read. This plan does not repeat it.

## Lanes and Permissions

The lanes come from the lane table in `SPLIT.md`, in the lanes folder. Each lane has one tier label.

| Lane                 | Tier        | Work                                           | Host              |
| -------------------- | ----------- | ---------------------------------------------- | ----------------- |
| undercurrent-lead    | tier:now-1  | Undercurrent on kore-prod                      | kore-agent-runner |
| names-lead           | tier:now-2  | public names and certificates                  | kore-agent-runner |
| data-lead            | tier:now-3  | back up, restore and rebuild                   | kore-agent-runner |
| prod-path-lead       | tier:now-4  | deliver the platform to prod and keep the host | kore-agent-runner |
| app-contract-lead    | tier:next-1 | App contract with Kore                         | kore-agent-runner |
| feature-flags-lead   | tier:next-2 | switch a change in stages                      | kore-agent-runner |
| dangerous-parts-lead | tier:next-3 | the dangerous parts, first slice               | kore-agent-runner |

agent-runtime-lead sent this brief. It has no row in the lane table. Its App is an open point.

The sessions that merge or approve work as follows:

- owner-relay runs on the owner's Mac. It admin-merges by squash, pinned to the head. It gets its own merge App under this plan.
- owner-main may admin-merge. It approves exceptions to the owner's rules.
- principles-review may admin-merge only its own principle pull requests.
- judge is a spawned session. It runs the precheck, the approval and the merge as kore-judge.

Admin squash merge stays only with owner-relay, owner-main and principles-review. No lane App gets admin or a ruleset bypass.

### Permissions for each lane App

Every lane App has the same permissions. The lane App is the writer identity of its lane.

- Contents: write. A push needs it. The current writer grant in `tools/harness/src/session/role-token.ts` requests it.
- Pull requests: write. A pull request needs it to open.
- Issues: read.
- Checks: read.
- Actions: read.
- Metadata: read. Each current App requests it.

Name each lane App for its lane, for example kore-undercurrent-lead. Install each lane App on corekraft/kore. Install it on corekraft/undercurrent only when its lane changes that repository.

### Other Apps

- kore-reviewer keeps pull requests write, contents read and metadata read. It posts the principles review.
- kore-judge keeps pull requests write, contents write and metadata read. It approves and lands pull requests. It must stay a different App from every lane App.
- kore-orchestrator keeps issues write, pull requests write, contents read and metadata read. It serves the orchestrator and advisor roles.
- owner-relay merge App is new. Its permissions are contents write, pull requests write, checks read and metadata read. Whether it bypasses the main ruleset is an open point.

## Keys and Tokens

### Where a key lives today

Each App has three items in the identity store: the App ID, the installation ID and the private key. The item names are `kore.<app>.app-id`, `kore.<app>.installation-id` and `kore.<app>.private-key`.

- On macOS, the store is the login keychain.
- On Linux, the store is the file `~/.config/kore/identities.sops.json`. Sops reads it with the age key in `~/.config/sops/age/keys.txt`.

The harness signs each token request with the key. The token goes to the session as the `GH_TOKEN` variable.

### Where a key lives under this plan

A GitHub App private key never enters git, not even encrypted. It enters the platform only through the secrets API of the Secrets product. That rule is in [Application secrets never enter git, not even encrypted](../../docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md). The store keeps the key encrypted at rest.

The key is never printed and never logged. Agents never read the `kore.*` keychain items.

The harness on the host reads the key from the store when it mints a token. The session holds only the token. An installation token expires after one hour.

```mermaid
flowchart LR
  store[Secrets store holds the App key] -->|read when a token is minted| harness[Harness on the host]
  harness -->|signed token request| github[GitHub]
  github -->|installation token, one hour| harness
  harness -->|GH_TOKEN only| session[Lane session]
```

The store is not confirmed live. [Secrets capabilities](../../docs/domains/secrets/CAPABILITIES.md) lists OpenBao as decided. The rule above needs a store snapshot and off-box copies before any application value goes live. See the open point on the secrets store.

### Keys on the box

The Linux age key in `~/.config/sops/age/keys.txt` is a plaintext identity on the box. [AGENTS.md](../../AGENTS.md) names only the recorded exceptions. Any other identity on the box is a violation. See the open point on the Linux age key.

## Commit Identity

The App is only the API and push identity. The commit identity does not change.

- The commit author comes from the git configuration of the client that makes the commit. A push with an App token does not change the commit author.
- The commit identity stays Jun Jose <junners@users.noreply.github.com>.
- A pull request opened with a lane App token shows the author `app/<App name>`. For example, `app/kore-undercurrent-lead`. The proof is [Role tokens give writer and judge panes their own GitHub identities](../../docs/ideas/0001-role-tokens.md).
- The REST API shows an App login as `<App name>[bot]` with type `Bot`. The gh tool and GraphQL show `app/<App name>`. The tests in `tools/harness/src/cli/judge-approve-command.spec.ts` show this. The [Contributor Guide](../../docs/guides/contributor.md) describes it.
- The judge refuses to approve a pull request that its own login wrote. A lane App never approves its own pull request. kore-judge approves it.

The author of a squash commit on main, when the pull request author is an App, is an open point.

## Token Choice

### How a session picks its token

Two code paths pick the token today:

- `roleToken` in `tools/harness/src/session/role-token.ts` maps a role to an App, a PAT or the owner's login.
- `tokenFor` in `tools/harness/src/session/exec.ts` sets `GH_TOKEN` for each session. It removes any inherited `GH_TOKEN` and `GITHUB_TOKEN`.

The file `tools/harness/src/cli/review-identity.ts` gives the reviewer identity.

Under this plan, each lane adds one entry to the map in `role-token.ts`. The entry names the lane App and its permissions. The gh calls of a lane session use that same token. So the core calls of a lane count against its own App.

### When the token is missing

Today, three cases exist:

- A role with an identity but no token stops the session before it starts.
- A mint error stops the session.
- A role that the map does not name gets no `GH_TOKEN`. Its gh calls then use the host's own login.

This plan closes the third case. A lane that the map does not name stops before it starts, as the other two cases do.

Fail closed. No lane falls back to the shared user token, the owner's login or a PAT. Lane sessions never read `kore.judge.pat`.

The errors read as follows:

- Lane not in the map: "The role token map has no GitHub App for lane `names-lead`. Add its entry to the map in `tools/harness/src/session/role-token.ts`, then start the session again."
- Key or App ID missing: "The secrets store has no key for GitHub App `kore-names-lead`. Store the key as the Owner Steps set out, then start the session again."
- Mint error: "Could not mint a token for lane `names-lead` from GitHub App `kore-names-lead`. Check the installation of that App on corekraft/kore, then start the session again. The session does not fall back to another token."

## Owner Steps

The owner does these steps once. An org admin of corekraft does the registration and the install.

1. Register one App for each lane in Lanes and Permissions, and one merge App for owner-relay. Use only the permissions that the plan lists. Give no App an admin permission or a bypass.
2. Read the price that registration shows. The lead's brief says that a GitHub App has no price in the corekraft plan. The owner confirms this at registration. If registration shows any price, the owner stops and tells the lead.
3. Install each App by an org admin on corekraft/kore. Install it on corekraft/undercurrent only for its lane that needs it.
4. Generate one private key for each App. Do not paste a key into chat, a ticket or git. Store it in the secrets store once that store is live.
5. Record the App ID and the installation ID of each App under the names `kore.<app>.app-id` and `kore.<app>.installation-id`.
6. Before you install the first lane App, decide each open point below.

## Measure

The measure shows whether one lane still locks out the others.

- Method: for each lane and each hour, count the core calls that the lane uses. The harness records the count. The exact recording belongs to the factory budget work. See [feat(factory): the harness commands that read GitHub cost few calls, fail fast on a rate limit and share one budget](https://github.com/corekraft/kore/issues/7757).
- Before: one hour on the shared user token, with the calls of each lane counted by session.
- After: one hour with each lane on its own App, with the same work, and the calls of each lane counted by its App.
- Win: no lane gets a rate-limit error while another lane runs. The remaining calls of one lane do not change when another lane runs.

The base limit is 5,000 core calls each hour for each installation. See the open point on the rate-limit base.

## Rollback

1. The owner removes the installation of each lane App on corekraft/kore. Each lane then stops with the error in Token Choice. No lane falls back to another token.
2. A git revert of the lane entries in `tools/harness/src/session/role-token.ts` restores the token route from before this plan.

The ticket asks that the shared token comes back on rollback. Token Choice forbids that fallback at run time. This plan reads the rollback as a git revert. The open point on rollback asks the owner to confirm.

## What Stays Open

Each point needs an owner decision.

- **Linux age key.** The plaintext age key in `~/.config/sops/age/keys.txt` is an identity on the box that AGENTS.md does not name. The owner decides one of two things. Either record an exception in AGENTS.md, or keep the lane keys off the box until the secrets store is live. AGENTS.md needs a new entry only if an App key stays on disk.
- **Ruleset strict checks.** The file `.github/rulesets/main.json` says strict status checks are on. The live ruleset `main`, id 26788821, has them off. The lane split says off. The owner decides which state is right, and whether the file or the live rule changes.
- **Admin merge path.** The lane split names an owner bypass. The live ruleset has no bypass actor, and the source of the bypass is not found. The owner decides how owner-relay, owner-main and principles-review merge. The owner also decides whether owner-relay's merge App is in the bypass.
- **Merge App for principles-review.** The App of principles-review requests contents read only. A squash merge needs contents write. The owner decides whether principles-review gets a merge App.
- **App price.** The lead's brief says that a GitHub App has no price in the corekraft plan. The research did not confirm this. The Marketplace page did not load. The owner confirms the price at registration. If registration shows any price, the owner stops and tells the lead.
- **agent-runtime-lead.** This session has no row in the lane table. The owner decides whether it gets its own App.
- **Secrets store live.** The store is not confirmed live. The owner decides whether the lane keys wait for the store, or stay on disk until it is live. Before any application value goes live, [Application secrets never enter git, not even encrypted](../../docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md) needs a store snapshot and off-box copies. The macOS keychain record, [The macOS keychain holds workstation secrets until the secrets store takes them](../../docs/domains/secrets/decisions/0297-the-macos-keychain-holds-workstation-secrets-until-the-secrets-store-takes-them.md), is still proposed.
- **Squash commit author.** [The judge token gets contents write so the judge lands what it approves](../../docs/domains/factory/decisions/0205-the-judge-token-gets-contents-write-so-the-judge-lands-what-it-approves.md) says that a squash commit keeps the pull request author. This plan does not confirm that for an App author. The merge-method page of GitHub did not load.
- **Rate-limit base.** The corekraft plan is free. So the base limit is 5,000 core calls each hour for each installation. The count of repositories and users was not made, so the real limit may be higher. The owner decides whether the measure step counts them before registration.
- **Existing App settings.** The maximum permissions in the settings of each current App were not read. The owner checks them before registering the lane Apps. The owner also decides whether kore-reader stays. After this plan, no lane uses it.
- **Owner login routes.** When the owner-writer flag is off, the judge reads `kore.judge.pat`, and that PAT acts as the owner account. When the flag is on, the writer uses the owner's login. The owner decides when these routes end. No lane session uses them under this plan.
- **Rollback.** The ticket asks that the shared token comes back on rollback. Token Choice forbids that fallback at run time. The owner confirms that a git revert is the rollback.
