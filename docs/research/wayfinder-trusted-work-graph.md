---
summary: Evidence for the design of Wayfinder, the trusted work graph. It covers order rules, parallel safety, the trust limits of GitHub issues, the present code, three storage shapes and overlapping tickets. Eight facts touch a settled point. It gives no recommendation.
last-verified: 2027-01-01
---

# Research: evidence for the design of Wayfinder

Ticket: [spec(lanes): Wayfinder is the trusted, ordered graph of work, and the merge of each turn starts the next](https://github.com/corekraft/kore/issues/10042). This note is part of the Wayfinder shaping. The code lines are from commit `eb630a04b7`. The note gives trade-offs. It gives no recommendation.

The web facts come from search summaries of the named pages. Nobody read the full pages for this note. Check a web fact on its page before you build on it. The one exception is the payload schema of an edited issue, which the main session checked.

## Facts that touch a settled point

1. **agent-runtime refuses the issue of an outside author.** It accepts the owner and four named apps ([GitHubTicketSources.kt](../../apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/work/GitHubTicketSources.kt) lines 17 to 18, 58 to 61 and 79 to 89). An accept in Wayfinder alone does not let such an issue run.
2. **agent-runtime reads the text from GitHub when work starts.** It reads no Wayfinder copy (the same file, lines 47 and 69 to 73). The consent path compares a hash and refuses a changed text ([ConsentWork.kt](../../apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/consent/ConsentWork.kt) lines 65 to 68). The copy is not final for the agent until agent-runtime changes.
3. **Lanes cannot write to GitHub.** Each write call of the adapter throws `not-enabled` ([GitHubAdapter.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/github/GitHubAdapter.kt) lines 43 to 49). The comment at work start needs a write adapter first.
4. **No person can get a Lanes token today.** An agent that acts for the owner calls as itself. Thus Wayfinder records the agent, not the owner. Section 4 gives the evidence.
5. **Undercurrent must not scan.** The owner of a subject pushes it ([Undercurrent charter](../domains/undercurrent/CHARTER.md), lines 40 to 41 and 81 to 83). The settled direct read is a pull, which is new for this service.
6. **Shape C does not fit the settled entry rule.** Shape C makes a merge the accept. The settled rule makes one API call the accept. Shape C fits only if that API call makes the commit.
7. **A third rule says that GitHub is the truth.** The [Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md) says so (line 60). The new decision must change it too, beside the two rules that the plan names.
8. **The present code puts work in the queue with no accept.** The queue shows each open leaf with the product label, from any author. `next-claim` can grant such a leaf when no stored order exists. The commit is `84d99df2c4`, and its [feat(lanes): a new issue enters the queue with no session, and the queue names each missing label](https://github.com/corekraft/kore/issues/9538) is still open.

## 1. Order

### Rules that are deterministic

| Rule | What it gives | Limit |
| --- | --- | --- |
| Topological levels | All nodes with no open blocker form one level, and each level can run in parallel | The order in a level needs its own tie-break |
| Longest chain (critical path) | The chain that sets the end date | With no estimate, each node has weight 1 |
| Count of work unblocked | The node that frees the most work goes first | A count of all descendants can count one node for many blockers |
| Stable tie-break | The same input gives the same answer | Use values that never change, such as the accept time and the issue number |

### How other tools do it

- **Python `graphlib`.** It gives the ready nodes level by level. The order in a level can depend on the order of the input. `prepare()` raises `CycleError` and reports one cycle only ([graphlib](https://docs.python.org/3/library/graphlib.html)).
- **Ninja 1.12.** It starts the command with the longest path to the target first. Each real command has weight 1. A tie goes to the command that comes first in the build file ([Add simplified critical path scheduler](https://github.com/ninja-build/ninja/pull/2177)). An earlier proposal used measured run times as weights ([Add critical path scheduler](https://github.com/ninja-build/ninja/pull/2019)). Ninja reports a dependency cycle as an error and lists its nodes ([example report](https://github.com/ninja-build/ninja/issues/935)).
- **Ninja pools.** A command whose pool is full waits until the pool has room ([build.cc mirror](https://android.googlesource.com/platform/external/ninja/+/0d6ce3e15c9903b299d317f1d034532355201592/src/build.cc)).
- **Airflow.** The default `weight_rule` is `downstream`: a task gets the sum of the weights of all tasks after it. `upstream` and `absolute` are the other rules ([Priority weights](https://airflow.apache.org/docs/apache-airflow/stable/administration-and-deployment/priority-weight.html)). The [2.8 page](https://airflow.apache.org/docs/apache-airflow/2.8.4/administration-and-deployment/priority-weight.html) lists only `downstream` and `absolute`. The weights also work with pools, which limit the tasks that run at once ([2.4 page](https://airflow.apache.org/docs/apache-airflow/2.4.3/concepts/priority-weight.html)).
- **beads `bd ready`.** It lists tasks with no open blocker ([beads](https://github.com/gastownhall/beads)). Its sort policies are `priority`, `oldest` and `hybrid`. Unofficial copies disagree about the default: [one says `priority`](https://www.mintlify.com/steveyegge/beads/cli/ready), [one says `hybrid`](https://github.com/tEhThing/steveyegge-beads). A related project gives the tie order as priority, creation time, then id ([pull request](https://github.com/gastownhall/gascity/pull/5629)). An open request says that no policy reads the graph, and asks for a sort by waiting work ([sort policy request](https://github.com/gastownhall/beads/issues/8918)).
- **GitHub merge queue.** It merges in first-in, first-out order. A person can move an entry to the front ([Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)). A setting limits the builds that run at once ([Enterprise Server page](https://docs.github.com/en/enterprise-server@3.19/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)).
- **Zuul.** By default it refuses a dependency cycle between changes ([Project gating](https://zuul-ci.org/docs/zuul/latest/gating.html)).
- **Bazel.** It runs actions along a directed acyclic graph ([Glossary](https://bazel.build/reference/glossary)). This note found no statement of its order among ready actions.

### What this repository does today

- **The harness ready list** sorts by priority, unblock count, age and number ([lanes-ready.ts](../../tools/harness/src/queue/lanes-ready.ts) lines 63 to 93). The unblock count includes indirect work. With a ranking, the sort is class, score, unblock count, age and number. Edges for a shared file do not count ([unblock.ts](../../tools/harness/src/queue/unblock.ts) line 22).
- **Critical path.** The harness has a longest-chain function with a number tie-break. It returns nothing when the graph has a cycle ([critical-path.ts](../../tools/harness/src/plan/graph-rules/critical-path.ts) lines 59 to 113).
- **Cycles.** The harness finds each cycle with strongly connected components and names the links to remove ([cycles.ts](../../tools/harness/src/plan/graph-rules/cycles.ts)).
- **The decision.** The [Work is shaped as decision, contract, flagged implementation, live proof and activation](../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md) already sets a sort (lines 45 to 49).
- **Lanes has two orders.** `GET /queues` shows the stored list and then the other open leaves by number ([QueueView.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/queues/QueueView.kt) lines 40 to 41). `POST /next-claim` reads only the stored list when that list is not empty ([NextClaimController.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/claims/NextClaimController.kt) lines 239 to 245). One function must give both answers if two readers must agree.

### Cycle handling: three choices

- Refuse an edge that closes a cycle at write time. The graph stays valid, but an intake from GitHub must then keep a refused edge somewhere.
- Accept the edge and report the cycle. Each node of the cycle is never ready.
- Refuse the whole accept. It is simple, but one bad link stops good work.

Kahn's algorithm gives the topological levels. It also shows a cycle: its output then has fewer nodes than the graph ([topological sorting](https://en.wikipedia.org/wiki/Topological_sort)).

This note found no GitHub documentation that says whether GitHub refuses a dependency cycle.

### Inputs to store for a repeatable answer

- The nodes: issue number, goal, product, state, accept time and the accepted text hash.
- The edges: blocker, blocked, kind (needed to build, needed to prove, shared file), who added it and when.
- The goal ranks and each pin, with the caller, the time and the reason.
- The open claims, the open pull requests and the weights at the time of the answer.
- The file list of each node.
- The version of the order rule.

Lanes reads the open pull requests and the issue states from GitHub at each claim. A person cannot repeat an old answer unless Wayfinder stores those values.

## 2. Parallel safety

A blocker edge is not the only reason that two ready slices are unsafe together.

| Reason | Evidence | What a check needs |
| --- | --- | --- |
| Same file or folder | The harness reports an error for two open, unblocked tickets that share a path and have no link ([shared-file.ts](../../tools/harness/src/plan/graph-rules/shared-file.ts) lines 4 to 60). The [issue tracker rules](../agents/issue-tracker.md) define `## Files` and `edge:hot-file` (lines 50 to 56) | A path list for each slice, compared by prefix |
| A file that most changes touch | 43 commits from 2026-12-18 changed `apps/lanes/README.md` or `apps/lanes/flags.yaml` (`git log` on the two paths) | A list of shared registry files, or a merge rule for them |
| Two products share a file | A shared-file link between products is refused. A contract ticket is necessary (`shared-file.ts` lines 70 to 93) | The product of each slice |
| A wrong or absent file list | [spec(lanes): Lanes shows which tickets can start side by side, why a free slot stays empty, and which claim does not move](https://github.com/corekraft/kore/issues/9814) asks how to handle it | A check of the result against the list |
| Database migration versions | Lanes migrations carry ticket numbers as versions, and [Migrate.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/migration/Migrate.kt) does not set `outOfOrder`. The Flyway default is false ([Out of order setting](https://documentation.red-gate.com/flyway/reference/configuration/flyway-namespace/flyway-out-of-order-setting)). A lower version that merges later can fail | A rule that one migration slice of a service runs at a time, or versions set at merge |
| Same work, or work already built | [spec(lanes): Lanes shows which tickets can start side by side, why a free slot stays empty, and which claim does not move](https://github.com/corekraft/kore/issues/9814) reports one case of each on 2026-12-30 | A judgment by a lead or an envoy |
| A narrow resource | [spec(lanes): Lanes shows which tickets can start side by side, why a free slot stays empty, and which claim does not move](https://github.com/corekraft/kore/issues/9814) names heavy test runs, live proofs and reviews, each with its own limit | A count and a limit for each resource |

agent-runtime already has a check of a result against the file list. With ticket files, it refuses a changed path that the `## Files` section does not permit ([StoredTicketWork.kt](../../apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/work/StoredTicketWork.kt) lines 260 to 283). It also refuses some path names and folders completely ([TicketFiles.kt](../../apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/work/TicketFiles.kt) lines 16 to 35). Thus some ready slices cannot run in a sandbox. Wayfinder must know that before it gives the slice.

### A count on the real tickets

The main session measured the open issues with the label `product-lanes` on 2027-01-01. This note did not repeat the count.

| Measure | Count |
| --- | --- |
| Leaves | 89 |
| Leaves with no open blocker | 45 |
| Of those 45, leaves with a file list | 19 |
| Of those 19, leaves that list the whole folder `apps/lanes`, `apps/lanes/src` or `apps/lanes/src/main` | 16 |
| Leaves that share no path, from a first-fit pass in number order | 2 |
| Open blockers without the label `product-lanes` | 11 |

- A path check cannot judge the 26 ready leaves with no file list.
- A whole folder in a file list collides with each file below it. With such lists, a path check permits very little parallel work.
- A first-fit pass does not always find the largest set.
- The graph must hold blockers from outside the product label.

## 3. GitHub trust

### Who can change what on a public repository

| Action | Who can do it |
| --- | --- |
| Edit the title or body | The author, and the Moderate, Write, Maintain and Admin roles ([repository roles](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization), [editing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/editing-an-issue)). The documents disagree about Triage (see below) |
| Close or reopen | The author for their own issue, and Triage or higher for each issue ([closing an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/closing-an-issue)) |
| Add a label | Triage or higher. The REST API drops labels from a caller with no push access, with no error ([REST issues](https://docs.github.com/en/rest/issues/issues)). The two pages state the lowest role differently |
| Add a sub-issue | Triage or higher. The child has the same repository owner. A parent has at most 100, on at most 8 levels ([adding sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues), [REST sub-issues](https://docs.github.com/en/rest/issues/sub-issues)) |
| Add a dependency | Triage or higher. At most 50 for each relation type ([issue dependencies](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-issue-dependencies), [changelog](https://github.blog/changelog/2025-08-21-dependencies-on-issues/)) |
| Delete an old edit of a text | The author and users with write access can remove the content of one revision ([tracking changes](https://docs.github.com/en/communities/moderating-comments-and-conversations/tracking-changes-in-a-comment)) |

**The Triage question stays open.** The [roles page](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization) does not let Triage edit the text of another person. The [REST issues page](https://docs.github.com/en/rest/issues/issues) says that Triage can edit an issue with the update call. A design must treat a Triage account as a possible editor.

Three results for the design:

- The author of an issue controls its text and can close it. A closed blocker is not proof of completed work.
- A label is not proof of trust by itself. A template can add labels ([issue form syntax](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms)), and [decision-brief.yml](../../.github/ISSUE_TEMPLATE/decision-brief.yml) adds one.
- GitHub edit history is not a safe record of the accepted text. Wayfinder must keep its own copy.

### How to detect an edit

- **Webhook `issues`, action `edited`.** The [published payload schema](https://github.com/octokit/webhooks/blob/main/payload-schemas/api.github.com/issues/edited.schema.json) requires a `changes` object. `changes.title.from` and `changes.body.from` hold the previous text. Outside reports say that a `changes.body` key can appear with no real body change. Thus compare the old value with the new value.
- **Webhooks `sub_issues` and `issue_dependencies`** report edge changes (the same page).
- **Delivery limits.** GitHub does not send a failed delivery again by itself. A caller can ask again for 3 days. The receiver has 10 seconds to answer. Deliveries can arrive out of order ([failed deliveries](https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries), [troubleshooting](https://docs.github.com/en/webhooks/testing-and-troubleshooting-webhooks/troubleshooting-webhooks)). The `X-Hub-Signature-256` header signs each delivery ([validation](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries)).
- **APIs.** The REST events have `renamed` with the old and new title ([issue event types](https://docs.github.com/en/rest/using-the-rest-api/issue-event-types)). GraphQL `Issue` has `lastEditedAt` and `editor` ([GraphQL issues](https://docs.github.com/en/graphql/reference/issues)).
- **A hash.** Lanes and agent-runtime already use SHA-256 of the title, a newline and the body ([TicketWorkPort.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/work/TicketWorkPort.kt) lines 7 to 8, [Seams.kt](../../apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/work/Seams.kt) line 14). A new read and a compare find a change even when a webhook is lost.

### Rate limits

- An authenticated user has 5,000 REST requests each hour. An app installation can have up to 12,500 ([REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)).
- Secondary limits are 900 points each minute for REST and 2,000 for GraphQL. A read costs 1 point and a write costs 5. Content creation is about 80 each minute and 500 each hour (the same page). The second number limits the comments on issues.
- GraphQL has 5,000 points each hour ([GraphQL limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api)).
- An authorized conditional request with a 304 answer does not count against the primary limit ([best practices](https://docs.github.com/rest/guides/best-practices-for-using-the-rest-api)).

Today one eligible candidate costs up to four REST reads. It also costs one paged GraphQL read of pull requests ([Eligibility.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/Eligibility.kt), `GitHubAdapter.kt` lines 20 to 30, `NextClaimController.kt` lines 246 to 255). A stored graph removes these reads from the claim path.

## 4. Present code

### What the design can use again, and what must change

| Part | Use again | Change |
| --- | --- | --- |
| `wayfinder` | One function with named reasons: closed, has sub-issues, open blocker, not ready, open pull request | It reads GitHub live and does not check the author. It is not a graph |
| GitHub port | Reads of state, labels, blockers, parent and open leaves | `IssueView` has no title, body, author or edit time ([GitHubPort.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/github/GitHubPort.kt) lines 29 to 36). No writes. No webhook route |
| `queues` | A version for each product, a refusal of a stale version, safe repeats ([QueueBoard.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/queues/QueueBoard.kt) lines 33 to 55) | It orders leaves, not goals, and has no pin and no caller. Only weights and slots write the audit log. The lock works in one process only |
| `claims` | One open claim for each leaf in the database, safe repeats, sandbox start ([Lanes starts the sandbox of a claim and binds the claim to its holder](../domains/lanes/decisions/0476-lanes-starts-the-sandbox-of-a-claim-and-binds-the-claim-to-its-holder.md)) | `POST /claims` fixes the product and the lane to `lanes` ([ClaimsController.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/claims/ClaimsController.kt) lines 545 to 547). A claim stores no work definition |
| `requests` | The states of a request. A goal is near to an accepted request | Requests live in memory and hold no issue body ([Request.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/requests/Request.kt) lines 7 to 19, [Lanes README](../../apps/lanes/README.md) line 52) |
| `lane_records` | A brief and a state for each product, versioned, at most 32 KiB, with a check for secrets | It has no record for one slice. The handoff needs one |
| `work` | A give call with the ticket number and the hash ([LaneTicketWork.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/work/LaneTicketWork.kt) lines 12 to 18) | No route calls it in the main code. It sends no copy of the text |
| MCP server | Six tools that send the token of the caller | The application does not include the module ([MCP README](../../apps/lanes/mcp/README.md) line 16). It has no accept tool |
| agent-runtime `work` | `TicketSources` is a seam for a second text source (`Seams.kt` lines 17 to 21) | It needs the accepted copy, or a hash from Wayfinder on each path. It sends title and body to the sandbox only, with no brief (`StoredTicketWork.kt` lines 153 to 163) |
| Undercurrent | The registration of lanes and the lane screen | See below |

**Undercurrent today.** Lanes pushes every five minutes ([LaneSubjectPushSchedule.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/push/LaneSubjectPushSchedule.kt)). The lane subject is at most 16 KiB ([lane-subject.schema.json](../../apps/undercurrent/schema/lane-subject.schema.json)). Its limits are 50 requests, 10 current work items, 10 pull requests, 5 blockers and 5 asks. A graph does not fit it.

The service offers no action ([Undercurrent charter](../domains/undercurrent/CHARTER.md), lines 49 to 50). Thus a person changes the graph through the Wayfinder API, not on this screen. The app uses only public contracts ([app rules](../../apps/undercurrent/AGENTS.md)).

**The language check.** The STE check is a TypeScript command ([ste-commands.ts](../../tools/harness/src/cli/ste-commands.ts)). Lanes is Kotlin. An accept that runs the check needs a port, a service call or a check by the caller.

### The accept step: who can call as themselves

- **The gate.** Lanes accepts a platform token with the audience `lanes`, the claims `azp` and `sub`, and a scope ([PlatformTokenAuthorizer.kt](../../apps/lanes/src/main/kotlin/dev/kore/lanes/security/PlatformTokenAuthorizer.kt) lines 53 to 82). The caller identity is `azp/sub`.
- **Scopes.** The chart lists eight: `read`, `set-weight`, `write-request-state`, `admit`, `make-claim`, `order-queue`, `write-lane-record` and `read-lane-record` ([_helpers.tpl](../../infra/charts/platform-keycloak/templates/_helpers.tpl) line 2). No accept scope exists.
- **Clients.** Only an agent client can ask for the audience `lanes` ([agent-clients.yaml](../../infra/charts/platform-keycloak/templates/agent-clients.yaml) lines 16 and 41 to 51). The only declared clients are two test clients for kore-local ([local values](../../infra/environments/local/values/platform-keycloak.yaml)). The flag `lanes-token-scopes` is off in local and nonprod.
- **The owner.** The [Kore CLI client](../../infra/charts/platform-keycloak/templates/cli-client.yaml) has no `lanes` audience. The [Kore terminal client](../../infra/charts/platform-keycloak/templates/agent-runtime-owner-client.yaml) has the audience `agent-runtime` only.
- **The envoy.** The queue route accepts only the caller that `lanes.envoy-of.<product>` names. The main configuration names an example product only ([application.yaml](../../apps/lanes/src/main/resources/application.yaml) lines 20 to 22).
- **On behalf of the owner.** An agent acts for a person only by token exchange ([Agents have their own identity for each role and act for a person only by token exchange](../domains/identity/decisions/0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md)). The chart turns the exchange off for a client with an audience (`agent-clients.yaml` line 94). The [Lanes gives tickets under a consent of the signed-in person](../domains/identity/decisions/0437-lanes-gives-tickets-under-a-consent-of-the-signed-in-person.md) is a second pattern. The service calls as itself under a recorded permit.
- **Grants.** The Lanes main code calls no Grants API. The flag `grants-service` is off in each environment.
- **MCP.** No MCP tool reaches a running service from the Lanes application.

The open ticket for this part is [request(identity): the grants for Lanes callers and the sign-in for the lanes view (request from Lanes)](https://github.com/corekraft/kore/issues/7730).

## 5. Storage

### What exists

- Lanes has a PostgreSQL database claim with backup and `Retain`, for kore-local only ([lanes.yaml](../../infra/environments/local/records/lanes.yaml)).
- Tables: claims and claim requests, lane records, queue entries, weight entries, audit entries and stream events ([migrations](../../apps/lanes/migrations)). No table holds an issue, an edge or a goal.
- The code adds a row for each claim event, queue change and weight change. It does not change an old row.
- The database holds the queue orders when it exists ([The queue orders, their retry keys and their versions live in the Lanes database when the database exists](../domains/lanes/decisions/0492-the-queue-orders-their-retry-keys-and-their-versions-live-in-the-lanes-database-when-the-database-exists.md)). It also holds the weights, the events and the audit trail ([The weights, the events and the audit trail live in the Lanes database when the database exists](../domains/lanes/decisions/0495-the-weights-the-events-and-the-audit-trail-live-in-the-lanes-database-when-the-database-exists.md)).
- Requests and timeline lines are in memory ([The timeline store keeps the lines in memory until a durable store holds them](../domains/lanes/decisions/0494-the-timeline-store-keeps-the-lines-in-memory-until-a-durable-store-holds-them.md)).
- Work order is Lanes data, with an audit entry for each change ([A product envoy and a lane lead run each product, the owner sets weights, and Lanes moves work by events](../decisions/0318-a-product-envoy-and-a-lane-lead-run-each-product-the-owner-sets-weights-and-lanes-moves-work-by-events.md), lines 84 to 87).
- The restore of this database has an open ticket: [request(data protection): the backup and the tested restore of the Lanes database (request from Lanes)](https://github.com/corekraft/kore/issues/7732).

### The three shapes

| Shape | For | Against |
| --- | --- | --- |
| **A.** Current state and audit lines | The smallest build. `lane_records` is a versioned current state already. The audit table holds old and new values | An old answer repeats only if the audit lines hold each input. A replay needs new code |
| **B.** Numbered versions | Queue and weight entries already carry versions. Each answer can name its version. It gives a clear stale-write refusal | A version must also cover GitHub-derived values, or the answer does not repeat. Rows grow, and the queue board reads all rows at each call (`QueueStore.kt` lines 75 to 102). One counter must be safe with two replicas |
| **C.** Accepted work in git | History, diff and review come with git. Precedent: the consent and the flag state are files in git. The repository is the backup | It conflicts with the work-order rule above and with one accept call. Lanes cannot write to git. Each rank change and each pin needs a merge. The ranked order is public |

Points that hold for all three shapes:

- The work definition at work start must be a row or a file that nothing changes later.
- A copy of outside text can hold a secret. A database with backup keeps it, and a comment publishes it again. Check the text at accept.
- A replica-safe write needs a database rule, not a process lock. See [fix(lanes): the queue entries refuse two changed rows with one version in the database](https://github.com/corekraft/kore/issues/9941).
- The restore drill must be proven before the store is the only truth.

## 6. Overlap

This list comes from one `gh issue list` query for open issues with the label `product-lanes`.

An open ticket can have merged code. The git log has commits with the titles of the queue entry, round cache and sandbox work tickets below.

The body of the [map: one ticket goes from Lanes through an agent sandbox to Undercurrent](https://github.com/corekraft/kore/issues/9371) holds a guideline of the product owner with eight parts. Three parts touch this design:

- Wayfinder gives the tickets in a fixed order.
- agent-runtime gets the brief, the state and the ticket, and runs an agent in a sandbox.
- The harness tools go away. Thus the harness order code is a model for Lanes, not a service that Lanes can call for a long time.

**Same ground as Wayfinder**

- [spec(lanes): Lanes shows which tickets can start side by side, why a free slot stays empty, and which claim does not move](https://github.com/corekraft/kore/issues/9814). It asks how two leaves collide, and it puts the picture in Undercurrent through the push.
- [feat(lanes): a new issue enters the queue with no session, and the queue names each missing label](https://github.com/corekraft/kore/issues/9538). It conflicts with entry by accept.
- [feat(lanes): the queue reads the open leaves of a product with the GitHub list call](https://github.com/corekraft/kore/issues/9640).
- [feat(lanes): Lanes reads GitHub with no credential, keeps a round for 5 minutes and shows its age](https://github.com/corekraft/kore/issues/9641).
- [feat(lanes): show the queue and the open claims of a product on its page](https://github.com/corekraft/kore/issues/7689).

**Storage and order**

- [feat(lanes): keep queue orders, slots and grant times in the Lanes database](https://github.com/corekraft/kore/issues/9375)
- [feat(lanes): a durable store holds the requests and the spend rows, so a restart keeps them](https://github.com/corekraft/kore/issues/9927)
- [feat(lanes): audit each queue change, and prove that a rerank never touches an open claim](https://github.com/corekraft/kore/issues/7554)
- [feat(lanes): the leaves of a stop-the-line request skip the weights](https://github.com/corekraft/kore/issues/7562)
- [feat(lanes): a closed or steered request stops new claims on its leaves](https://github.com/corekraft/kore/issues/7504)
- [fix(lanes): a label change between the read and the insert can still grant a leaf](https://github.com/corekraft/kore/issues/9755)
- [fix(lanes): a queue entry with a changed product label can go to the old product](https://github.com/corekraft/kore/issues/9746)
- [fix(lanes): one next-claim call reads the open pull requests once, not once for each leaf](https://github.com/corekraft/kore/issues/9962)
- [feat(lanes): a give-back keeps its reason, and only the opener of the claim may give it back](https://github.com/corekraft/kore/issues/9657). The handoff needs this reason.
- [fix(lanes): lane and product are fixed for a claim](https://github.com/corekraft/kore/issues/9758)
- [fix(lanes): two Lanes replicas can start two sandboxes for one leaf or key](https://github.com/corekraft/kore/issues/9751)

**GitHub read and write**

- [feat(lanes): read the blocked-by links of the lane sub-issues within 15 calls each hour](https://github.com/corekraft/kore/issues/8729)
- [feat(lanes): read the sub-issues, open pull requests and asks of each request once each hour](https://github.com/corekraft/kore/issues/8728)
- [feat(lanes): read the requests of the line from GitHub, with or with no credential](https://github.com/corekraft/kore/issues/8449)
- [feat(lanes): the real GitHub event intake with a signature check, for merged pull requests](https://github.com/corekraft/kore/issues/7513)
- [feat(lanes): the GitHub intake turns a finished check run and an owner digest comment into events](https://github.com/corekraft/kore/issues/7688)
- [feat(lanes): the claim mirror in dry-run: record the writes that it would make](https://github.com/corekraft/kore/issues/7472), [feat(lanes): the real GitHub write adapter for the claim mirror, for pilot leaves only](https://github.com/corekraft/kore/issues/7474) and [feat(lanes): the claim mirror writes through the GitHub port when its flag is on, and a read call lists the dry-run records](https://github.com/corekraft/kore/issues/7550)

**Start of work**

- [feat(lanes): Lanes gives a ticket to an agent sandbox and takes its result, behind an off flag](https://github.com/corekraft/kore/issues/9514)
- [feat(lanes): Lanes counts the tickets of a consent and refuses past the number, the end time or a stop](https://github.com/corekraft/kore/issues/9515)
- [feat(lanes): next-claim without a sandbox starts one](https://github.com/corekraft/kore/issues/9759)
- [map: one ticket goes from Lanes through an agent sandbox to Undercurrent](https://github.com/corekraft/kore/issues/9371)

## Not verified

- The full text of each web page. This note read search summaries only.
- Whether GitHub refuses a dependency cycle.
- Whether `lastEditedAt` covers a title change, and whether `Issue` has `userContentEdits`.
- Whether the REST timeline has an event for a body edit. The search found none.
- Whether a Triage account can in fact edit the text of another person.
- Whether a template adds its labels for an author with no Triage role.
- Whether the Lanes service runs in a cluster now. This note read no live system.
- Whether a late migration with a lower version fails the Lanes migrate command. Nobody ran it.
- The full text of the overlapping tickets, except [spec(lanes): Lanes shows which tickets can start side by side, why a free slot stays empty, and which claim does not move](https://github.com/corekraft/kore/issues/9814). This note read only part of [map: one ticket goes from Lanes through an agent sandbox to Undercurrent](https://github.com/corekraft/kore/issues/9371). The other entries rest on their titles.
- The count of open issues by outside authors. The plan says that members wrote all open issues.
- Whether a docs check needs a line for this note in `docs/index.md`. This note changed no other file.

## Sources

The web sources are the links above. The code and document sources are the paths above, at commit `eb630a04b7`. The glossary terms goal, accept and queue are in the [Lanes glossary](../domains/lanes/GLOSSARY.md).
