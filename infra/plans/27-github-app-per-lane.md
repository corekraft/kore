---
status: active
summary: Each lane gets its own GitHub App with the permissions its calls need. Keys stay in the identity store that the harness uses today, until a recorded decision moves them. A lane with no App stops before it starts. Documents only: no App is registered or installed, and no host changes.
last-verified: 2026-12-20
---

# GitHub App per Lane Plan

## Purpose

Ten lanes run today on kore-agent-runner. On 2026-12-19, prod-path-lead reported that the core rate limit resets at 22:01Z. Lanes received rate-limit answers around that time. No log names a login for those answers.

Each GitHub App installation has its own rate limit. When each lane has its own App, each lane has its own budget. One lane cannot use up the calls of another lane.

owner-main orders one App for each lane. This plan answers the seven parts of [docs(factory): the plan for one GitHub App per lane, so no lane can lock out the others](https://github.com/corekraft/kore/issues/7788).

The plan adds no code. It registers no App, installs no App and changes no host. The target cost is 0 dollars.

Related work is [feat(factory): the harness commands that read GitHub cost few calls, fail fast on a rate limit and share one budget](https://github.com/corekraft/kore/issues/7757). That work lowers the calls of each read. This plan does not repeat it.

## Which Sessions Use the User Login Today

Two flags decide the token route. Both are on in the local overlay only.

- `role-tokens` is on in `infra/environments/local/environment.yaml`, line 71.
- `owner-writer` is on in the same file, line 79.
- The overlays nonprod, prod, vps, managed-example and common do not name either flag.
- `infra/catalog/flags.yaml`, lines 934 and 935, say that both flags apply to local only.
- The code reads the flags from the local overlay of the main checkout only. See `tools/harness/src/session/role-token.ts` (lines 241 to 253) and `tools/harness/src/session/exec.ts` (lines 121 to 143).

The route of each session type, with both flags on:

| Session                                                                                                                                           | Route                                                                                          | Code                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| writer                                                                                                                                            | the owner login, from `gh auth token`                                                          | `role-token.ts`, lines 258 to 267 and 289 to 290                                          |
| judge                                                                                                                                             | App kore-judge                                                                                 | `role-token.ts`, lines 292 to 294                                                         |
| principles-review                                                                                                                                 | App kore-reviewer                                                                              | `role-token.ts`, line 126, and `tools/harness/src/cli/review-identity.ts`, lines 35 to 44 |
| advisor                                                                                                                                           | App kore-orchestrator                                                                          | `role-token.ts`, line 128                                                                 |
| orchestrator                                                                                                                                      | App kore-orchestrator, but no file in `.claude/agents` defines it, so session spawn refuses it | `role-token.ts`, line 128                                                                 |
| lane lead                                                                                                                                         | no token; the host gh login                                                                    | `role-token.ts`, lines 273 to 276, and `exec.ts`, lines 134 to 141                        |
| researcher and the read roles (challenger, reader, answerer, griller, decision-page, ticket-review, release-gate, goal-check, evidence-freshness) | no token; the host gh login                                                                    | `exec.ts`, lines 134 to 141                                                               |
| owner-relay and owner-main                                                                                                                        | no token in the code; the read found no code that starts them                                  | none                                                                                      |

The setting that decides each route is the role name in the map `IDENTITY_OF_ROLE`, together with the two flags.

- With `role-tokens` off, the writer, judge, principles-review and advisor sessions stop before they start. See `exec.ts`, lines 134 to 141. The other sessions do not change.
- With `owner-writer` off, the writer uses App kore-writer. The judge uses the token of `kore.judge.pat`, which acts as the owner account.

Facts that follow from the code:

- A lane lead and a researcher have no token. They use the host gh login.
- A writer uses the owner login while `owner-writer` is on.
- The logs name no login for the refusals of 22:01Z.
- A search of the owner-relay inbox and log found no line at 01:03Z.
- The claim that all sessions share one user's budget rests on the code above. No measured count per lane exists yet.

## Lanes and Permissions

### The lanes

The ten lanes run today on kore-agent-runner. The work of each lane comes from its goal file.

| Lane               | Work                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| undercurrent-lead  | builds Undercurrent, the cockpit of progress, activation and uptime for each registered service. Changes corekraft/undercurrent. |
| feature-flags-lead | builds feature flagging, the second application of Kore, from idea to product                                                    |
| attachment-lead    | product kore-api: how an app attaches to Kore                                                                                    |
| access-grants-lead | product Access and Grants (Identity): the Grants service, workload identity and agent identity for each role                     |
| names-lead         | every public name of Kore on corekraft.ca has a working HTTPS address with a trusted certificate                                 |
| data-lead          | back up, restore and rebuild: kore-nonprod rebuilt from git with its data restored                                               |
| prod-path-lead     | the platform is delivered to kore-prod by Argo CD from one signed release. Platform operations are safe to retry.                |
| products-lead      | the products and capabilities work after the decision on long-lived products                                                     |
| agent-runtime-lead | the agent runtime: each agent session in a throwaway agent sandbox, in six stages                                                |
| lanes-lead         | the Lanes product: product envoy, lane lead and weights. Lanes moves work by events.                                             |

Each lane gets its own App, agent-runtime-lead included. The lane lead and its writers share one identity, so one App serves both.

The sessions that merge or approve work as follows:

- owner-relay runs on the owner's Mac. It admin-merges by squash, pinned to the head. It gets its own merge App under this plan.
- owner-main may admin-merge. It approves exceptions to the owner's rules.
- principles-review may admin-merge only its own principle pull requests.
- judge is a spawned session. It runs the precheck, the approval and the merge as kore-judge.

Admin squash merge stays only with owner-relay, owner-main and principles-review, as it is today. No lane App gets admin or a ruleset bypass.

The ruleset and the admin merge route are out of scope for this plan. A separate ticket covers the difference between the file and the live rule.

- Separate ticket: [docs(factory): make the strict status checks of the ruleset main agree between its file and the live rule](https://github.com/corekraft/kore/issues/7801)

### Permissions of each lane App

The lane lead and its writers make the calls in the table below. Each permission names the call that needs it. The report gives no list of calls for each lane. So this plan derives one set from these calls, and every lane App requests it.

| Permission      | Level | Reason and call                                                                                                                                                                                                                                                              |
| --------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contents        | write | A writer pushes a branch. `judge merge` squash-merges with `gh pr merge --squash`, in `tools/harness/src/cli/judge-merge-commands.ts`, lines 190 to 195.                                                                                                                     |
| Pull requests   | write | A writer opens a pull request with `gh pr create`, in `tools/harness/src/cli/pr-commands.ts`, lines 98 to 105. It edits the body, in `pr-body-command.ts`, line 149. It reads the body, state, labels and files, in `tools/harness/src/evidence/write.ts`, lines 107 to 115. |
| Issues          | write | A lead files an issue with `gh issue create`, in `tools/harness/src/cli/decision-post-brief.ts`, lines 53 to 60. It comments with `gh issue comment`, in `decision-commands.ts`, line 64. It adds a label with `gh issue edit`, in `decision-ask-ports.ts`, line 90.         |
| Actions         | write | `pr evidence` dispatches the evidence workflow, in `tools/harness/src/cli/pr-evidence-actions.ts`, lines 9 and 165 to 175, when the flag `evidence-on-actions` is on. It lists and views its runs, in the same file, lines 79 to 92 and 120 to 128.                          |
| Checks          | read  | `pr checks` and `pr check` read the status rollup, in `tools/harness/src/cli/pr-checks.ts`, line 73.                                                                                                                                                                         |
| Commit statuses | read  | `pr check` reads the statuses of the head, in `tools/harness/src/evidence/audit.ts`, line 72.                                                                                                                                                                                |
| Commit statuses | write | `pr evidence` writes the status `kore/evidence`, in `tools/harness/src/evidence/status.ts`, lines 26 to 38.                                                                                                                                                                  |
| Metadata        | read  | Each GitHub App requests it.                                                                                                                                                                                                                                                 |

Points to prove at the pilot:

- Confirm at the pilot whether Issues write is also needed for a label on a pull request, in `tools/harness/src/orchestrator/tick-loop-landing.ts`, line 242. Confirm it also for a comment on a pull request, in `tools/harness/src/cli/review-gh.ts`, line 44.
- Commit statuses write is not confirmed to cover the read that `pr check` makes.
- A lane lead runs `judge merge` through its goal step 6. The researcher found the call in code. The pilot confirms whether a lane lead needs Contents write and Pull requests write for it.

### Installation on corekraft/undercurrent

Install a lane App on corekraft/undercurrent only when its lane changes that repository.

- undercurrent-lead changes corekraft/undercurrent. Its goal names that repository. It gets the installation.
- products-lead does not get the installation. Its own tickets are in corekraft/kore. It sends each map ticket that changes Undercurrent code to undercurrent-lead.
- For lanes-lead, no fact shows whether it changes corekraft/undercurrent. Its state file records two edited Undercurrent tickets for Lanes. The pilot decides this.
- For the other lanes, no fact shows that they change corekraft/undercurrent. They get no installation there. The pilot checks this.

### Other Apps

- kore-reviewer keeps pull requests write, contents read and metadata read. It posts the principles review.
- kore-judge keeps pull requests write, contents write and metadata read. It approves and lands pull requests. It must stay a different App from every lane App.
- kore-orchestrator keeps issues write, pull requests write, contents read and metadata read. It serves the orchestrator and advisor roles.
- kore-reader stays until the pilot shows that no session uses it. The command `harness gh-reader token` mints its token, in `tools/harness/src/cli/gh-reader-commands.ts`, lines 22 and 46. The researcher found no session route that uses it.
- The owner-relay merge App is new. Its permissions are contents write, pull requests write, checks read and metadata read. It has no bypass.
- principles-review gets no merge App.

## Keys and Tokens

### Where a key lives today

Each App has three items in the identity store: the App ID, the installation ID and the private key. The item names are `kore.<app>.app-id`, `kore.<app>.installation-id` and `kore.<app>.private-key`.

- On macOS, the store is the login keychain.
- On Linux, the store is the file `~/.config/kore/identities.sops.json`. Sops reads it with the age key in `~/.config/sops/age/keys.txt`.

The harness signs each token request with the key. The token goes to the session as the `GH_TOKEN` variable.

### Where a lane key lives under this plan

The lane keys use the identity store that the harness uses today for the current Apps. The plan does not wait for the secrets store.

Before the first lane key goes on the box, one of two things happens:

- access-grants-lead records the age key on kore-agent-runner as a recorded exception, by an ADR.
- access-grants-lead moves the identity store into the secrets store.

Owner-main approves that ADR. The tracking ticket is [decision(secrets): record the age key on kore-agent-runner as an exception, or move the identity store into the secrets store](https://github.com/corekraft/kore/issues/7802).

The key is never printed, logged or committed. Agents never read the `kore.*` keychain items.

The harness on the host reads the key when it mints a token. The session holds only the token. An installation token expires after one hour.

```mermaid
flowchart LR
  store[Identity store holds the App key] -->|read when a token is minted| harness[Harness on the host]
  harness -->|signed token request| github[GitHub]
  github -->|installation token, one hour| harness
  harness -->|GH_TOKEN only| session[Lane session]
```

The target route stays the one in [Application secrets never enter git, not even encrypted](../../docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md). That rule admits application secrets only through the secrets API. The precondition above covers the period before that route is live.

## Commit Identity

The App is only the API and push identity. The commit identity does not change.

- The commit author comes from the git configuration of the client that makes the commit. A push with an App token does not change the commit author.
- The commit identity stays Jun Jose <junners@users.noreply.github.com>.
- A pull request opened with a lane App token shows the author `app/<App name>`, for example `app/kore-products-lead`. The proof is [Role tokens give writer and judge panes their own GitHub identities](../../docs/ideas/0001-role-tokens.md).
- The REST API shows an App login as `<App name>[bot]` with type `Bot`. The gh tool and GraphQL show `app/<App name>`. The tests in `tools/harness/src/cli/judge-approve-command.spec.ts` show this. The [Contributor Guide](../../docs/guides/contributor.md) describes it.
- The judge refuses to approve a pull request that its own login wrote. A lane App never approves its own pull request. kore-judge approves it.

Pilot step 2 proves the author of a squash commit on main, when the pull request author is an App.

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
- A role that the map does not name gets no `GH_TOKEN`. Its gh calls then use the host's own login. A lane lead and a researcher use this path today.

This plan closes the third case. A lane that the map does not name stops before it starts, as the other two cases do.

Fail closed. No lane falls back to the shared user token, the owner's login or a PAT. Lane sessions never read `kore.judge.pat`.

The errors read as follows:

- Lane not in the map: "The role token map has no GitHub App for lane `names-lead`. Add its entry to the map in `tools/harness/src/session/role-token.ts`, then start the session again."
- Key or App ID missing: "The identity store has no key for GitHub App `kore-names-lead`. Store the key as the Owner Steps set out, then start the session again."
- Mint error: "Could not mint a token for lane `names-lead` from GitHub App `kore-names-lead`. Check the installation of that App on corekraft/kore, then start the session again. The session does not fall back to another token."

## Pilot

products-lead goes first. The owner names products-lead as the largest caller of GitHub calls. The report finds no count per lane, so that name is the owner's. The self-reported figures are these. products-lead reports about 100 blocked-by reads in one pass. It also reports about 8 label edits and retries by 13 writers. agent-runtime-lead reports one pass that read the blocked-by list of all 131 tickets.

The pilot runs these steps in order:

1. Register and install the App of products-lead with the lane manifest in Owner Steps.
2. Prove the squash author on one real merged pull request that the App authored. Run `git fetch origin main`. Then run `gh pr view <pr> -R corekraft/kore --json mergeCommit -q .mergeCommit.oid` to get the merge commit. Then run `git log -1 --format='%H %an <%ae>' <merge commit>`. The output must show Jun Jose <junners@users.noreply.github.com>. If it does not, stop and report to owner-main.
3. Read the maximum permissions of each current App in its settings.
4. Decide whether kore-reader has a user. Keep kore-reader until the pilot shows none.
5. Only after steps 2 to 4 pass, register and install the other lane Apps.

The pilot also proves each point marked in Permissions and Installation on corekraft/undercurrent.

The pilot logs the X-Accepted-GitHub-Permissions header of each call for each lane. The pilot then narrows the permission set of each lane from that log.

## Owner Steps

The org admin registers each App with the GitHub App manifest flow. Each registration is one filled page and one click by the org admin. A manifest holds permissions only and no secret.

1. Fill the manifest for the App. Replace each value in angle brackets.
2. Open the registration page with the filled manifest and click once.
3. The flow returns a code. Exchange the code for the App credentials. The exchange endpoint is a point to check at the pilot.
4. Install each App on corekraft/kore. Install undercurrent-lead's App on corekraft/undercurrent too.
5. Generate one private key for each App. Do not paste a key into chat, a ticket or git. Store it as the Keys and Tokens part sets out.
6. Record the App ID and the installation ID of each App under the names `kore.<app>.app-id` and `kore.<app>.installation-id`.

### Manifests

The lane manifest. Every lane uses it. Each lane fills its own name.

```json
{
  "name": "<lane App name, for example kore-products-lead>",
  "url": "https://github.com/corekraft/kore",
  "hook_attributes": {
    "active": false,
    "url": "<webhook URL, to check at the pilot>"
  },
  "redirect_url": "<redirect URL, to check at the pilot>",
  "public": false,
  "default_permissions": {
    "actions": "write",
    "checks": "read",
    "contents": "write",
    "issues": "write",
    "metadata": "read",
    "pull_requests": "write",
    "statuses": "write"
  },
  "default_events": []
}
```

The owner-relay merge manifest. It has its own set of permissions.

```json
{
  "name": "<merge App name, for example kore-owner-relay-merge>",
  "url": "https://github.com/corekraft/kore",
  "hook_attributes": {
    "active": false,
    "url": "<webhook URL, to check at the pilot>"
  },
  "redirect_url": "<redirect URL, to check at the pilot>",
  "public": false,
  "default_permissions": {
    "checks": "read",
    "contents": "write",
    "metadata": "read",
    "pull_requests": "write"
  },
  "default_events": []
}
```

The manifest fields come from the report, section 4. The report is sure of the names `name`, `url`, `hook_attributes`, `redirect_url`, `public`, `default_permissions` and `default_events`. It is sure that `metadata` is always read. It is not sure of these points, and the pilot checks each one:

- Whether GitHub accepts a manifest without `hook_attributes`, and whether `hook_attributes` needs `url` and `active`.
- Whether `default_events` accepts an empty list.
- Whether GitHub makes the App private when `public` is missing. The manifest sets `public` to false in both cases.

### Which lane uses which manifest

| App                   | Manifest                   |
| --------------------- | -------------------------- |
| undercurrent-lead     | lane manifest              |
| feature-flags-lead    | lane manifest              |
| attachment-lead       | lane manifest              |
| access-grants-lead    | lane manifest              |
| names-lead            | lane manifest              |
| data-lead             | lane manifest              |
| prod-path-lead        | lane manifest              |
| products-lead         | lane manifest              |
| agent-runtime-lead    | lane manifest              |
| lanes-lead            | lane manifest              |
| owner-relay merge App | owner-relay merge manifest |

## Measure

The measure shows whether one lane still locks out the others.

- Method: for each lane and each hour, count the core calls that the lane uses. The harness records the count. The exact recording belongs to the factory budget work. See [feat(factory): the harness commands that read GitHub cost few calls, fail fast on a rate limit and share one budget](https://github.com/corekraft/kore/issues/7757).
- Before: one hour on the shared user token, with the calls of each lane counted by session.
- After: one hour with each lane on its own App, with the same work, and the calls of each lane counted by its App.
- Win: no lane gets a rate-limit error while another lane runs. The remaining calls of one lane do not change when another lane runs.

## Rollback

1. The owner removes the installation of each lane App on corekraft/kore. Each lane then stops with the error in Token Choice. No lane falls back to another token.
2. A git revert of the lane entries in `tools/harness/src/session/role-token.ts` restores the token route from before this plan.

## Decided by Owner-Main

owner-main decided these points on the revision. Each one closes its open point.

- **Price.** GitHub Apps have no charge. The owner still stops at registration if any price shows.
- **Rate-limit base.** Do not count now. The measure step gives the real numbers.
- **Owner login routes.** Out of scope. No lane uses them.
- **Rollback.** A git revert is the rollback. Fail closed at run time stays.

## What Stays Open

Each point needs a decision or a check at the pilot.

- **One set of permissions for all lanes.** The report gives no call list or count per lane. So every lane App gets the same set now. The pilot narrows the set for a lane that makes none of the calls.
- **Permission points to prove.** Three points, listed under Permissions of each lane App. They are Issues write on pull request labels and comments, Commit statuses write covering the read, and whether a lane lead runs `judge merge`.
- **Manifest points to check.** The points under Manifests. The exchange endpoint of the manifest flow.
- **kore-reader.** Whether a session uses it. The pilot decides.
- **Maximum permissions of current Apps.** Read at the pilot.
- **Undercurrent installation for lanes-lead and the other lanes.** The pilot decides, as set out under Installation on corekraft/undercurrent.
- **Squash commit author.** Proved at pilot step 2. If the author differs, stop and report to owner-main.
