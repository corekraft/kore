# Cockpit snapshot schema

`snapshot.schema.json` is the contract between a publisher and the cockpit of Undercurrent. A publisher sends one snapshot per service. The snapshot holds the ideas, the features by environment and the uptime of that service. It never holds a token, a key or a private path.

## Texts and links

`text-rules.json` is the one list of rules for the texts and links of the cockpit records, and `text-examples.json` holds its examples. The harness applies the list, and `text-rules.spec.ts` of the harness tests it on the examples. The ingest of the BFF applies the same list behind the flag `undercurrent.cockpit-text-check`, and `TextRulesTest` tests it on the same examples. A test here, `text-rules.test.mjs`, holds the slug patterns of the schemas equal to the list.

The harness holds its own copy of the list, `tools/harness/src/cockpit/text-rules.json`, so that a build of the harness needs no other folder. A change of the list changes both files, and the tests hold them equal.

A sender does not put a commit into a text. It puts the commit into the link, as an address such as `https://github.com/corekraft/kore/commit/` and the commit. The rules refuse a long run of letters and digits in a text. A field of a layout that holds a commit is not a text: `commitFields` of the list names each one.

A link in a text is an issue, a pull request, an Actions run, a commit or a file on main of `https://github.com/corekraft/kore/`. It has no query. Its only fragment is a comment of an issue.

A slug of a cockpit record holds no run of 20 or more hex characters. Each slug pattern of the schemas refuses such a run, and `slugPattern` of the list gives its form.

## Rules

- A text field holds at most 80 characters (`maxLength` in `$defs`). The exception is the title of a lane subject request, which holds at most 120 characters. Its layout is in `lane-subject.schema.json`.
- A document is at most 64 KiB (`x-maxFileBytes`).
- The checker refuses an unknown field. The refusal names the field.
- A nullable field lists `null` in its type. Every other field must be present, except the optional fields below.
  - The top-level `mandates` block, which a snapshot may omit.
  - A mandate's `release`, which a mandate may omit.
  - The completion times `fullRunCompletedAt` and `pushRunCompletedAt` in a factory block's `main`, which a factory record may omit.
- Two parts are optional and are not in a required list: the top-level list `products` and the field `domain` of a service. A snapshot with neither part is valid.
- The top-level list `lanes` and the top-level number `lanesLeftOut` are optional too. See [Lanes in the snapshot](#lanes-in-the-snapshot).
- The top-level number `cardsLeftOut` is optional too. See [Platform cards in the snapshot](#platform-cards-in-the-snapshot).
- The top-level list `laneSubjects` is optional too. Each item is a lane subject, whose layout is in `lane-subject.schema.json`.
- The top-level object `factory` is optional too. See [Factory in the snapshot](#factory-in-the-snapshot).
- A product name holds no slash (pattern `^[^/]+$`), so the schema refuses a path in a name.
- A strip day holds `upMinutes` and `downMinutes`, each a whole number or `null`. A day with both `null` has no canary record: it is not measured, and it is never zero downtime.
- Each word field takes only the words the schema lists: `stage`, idea `state`, `cell`, uptime `state` and `reason`. A mandate's count, commit and `behind` fields take the word `unknown`. Its `oldestOpenPullHours` and `lastMergedAt` take `unknown` or `none`, for a value that is not known or not there.
- A snapshot carries `schemaVersion`, which is the integer 1, and `observedAt`, an ISO 8601 UTC time. It also carries the `plans` block and the `changes` block. The checker refuses a post that lacks one of the four.
- Each plan step carries the fields `alias`, `title`, `state`, `blockedCause`, `replaces`, `subjectKey`, `lastChange`, `link` and `proofLink`. The last two hold null or a GitHub issue or pull URL of at most 80 characters. `link` is the step's ticket or pull request. `proofLink` is the item that proves it. Each change carries `subjectKey`, `kind`, `before`, `after` and `observedAt`, and nothing else.

## Files

- `snapshot.schema.json`: the layout of the snapshot.
- `lane-record.schema.json`: the layout of the lane record that a lane posts to the ingest API. See [Lane record](#lane-record).
- `factory-record.schema.json`: the layout of the factory record that the factory posts to the ingest API. See [Factory record](#factory-record).
- `check.mjs`: the checker. It reads the schema with hand-written code and no validator library. It reads only the keywords that the schema uses, and a schema with any other keyword fails the test.
- `check.test.mjs`: the test. Run it with `node --test schema/check.test.mjs`.
- `lane-subject.schema.json`: the layout of the lane subject that Lanes pushes for one product. Its test is `lane-subject.test.mjs`, run it with `node --test schema/lane-subject.test.mjs`. Its fixtures are in `fixtures/lane-subject/`.
- `sandbox-report.schema.json`: the layout of the report that an agent sandbox posts to the registration API. Its test is `sandbox-report.test.mjs`, run it with `node --test schema/sandbox-report.test.mjs`. Its fixtures are in `fixtures/sandbox/`. See [Sandbox report](#sandbox-report).
- `agent-registration.schema.json`: the layout of the registration that an agent posts when it spawns: its role, lane, product and work item. The work item names the capability. Its test is `agent-registration.test.mjs`, run it with `node --test schema/agent-registration.test.mjs`. Its fixtures are in `fixtures/agent-registration/`.
- `wayfinder-graph.schema.json`: the layout of the lane graph that Wayfinder shows: the graph version, and for each lane its name, goal, progress, work now, next slice with its reason and later slices, and the list of what needs the owner. Its example is `wayfinder-graph.example.json`, and its test is `wayfinder-graph.test.mjs`, run it with `node --test schema/wayfinder-graph.test.mjs`.
- `check-cli.mjs`: the command line entry of the checker: `node check-cli.mjs <schema-file> <record-file>`. It exits 0 for a record that matches, 1 for a record that does not, and 2 for a wrong call. On a refusal it prints pointers only (for example `$.now`), never the record and never a value. It shows the name of a field that the schema does not list as `<unknown-field>`, because that name is part of the record. The workflow `cockpit-lane-post.yml` calls it.
- `check-cli.test.mjs`: the test of the entry. Run it with `node --test schema/check-cli.test.mjs`.
- `check-factory-redaction.mjs`: the check of a factory record that the schema cannot make: `node check-factory-redaction.mjs [--host-rules] <record-file>`. It refuses an owner name and a token-shaped string in `owner[].text` and `totals.terminals[].host`, with each rule of `FactoryRedaction.kt` of the BFF. With `--host-rules`, it also refuses the forms that only the host checks. These forms are other ways to write the owner name and more token shapes. It also refuses a key that names a password, a secret, a token or an API key before `:` or `=`. It refuses a word after `bearer`, and a tailnet address.

  The lane sender on the host passes that argument. The factory workflow does not pass it. It names the field and never the text. It exits 0 for a record that passes, 1 for a record that does not, and 2 for a wrong call. On a refusal it prints pointers only.
- `check-factory-redaction.test.mjs`: the test of that check. Run it with `node --test schema/check-factory-redaction.test.mjs`.
- `fixtures/`: one document for each case. The test checks each file here. A file in `fixtures/lanes/` named `lane-` or `refused-lane-` is a lane record, checked against `lane-record.schema.json`; every other file is a snapshot, checked against `snapshot.schema.json`. A file in `fixtures/factory/` named `factory-` or `refused-factory-` is a factory record, checked against `factory-record.schema.json`; the test for snapshots does not read that folder. The test refuses each file named `refused-`. It accepts every other file.
- The folder `fixtures/lane-subject/` holds the lane subject fixtures, which `lane-subject.test.mjs` checks against `lane-subject.schema.json`; the test for snapshots does not read it.
- The folder `fixtures/agent-registration/` holds the registration fixtures, which `agent-registration.test.mjs` checks against `agent-registration.schema.json`; the test for snapshots does not read it.

## Fixtures

| Fixture | Outcome | Why |
|---|---|---|
| `fixtures/all-well.json` | accepted | A snapshot of one service with every field of the layout, with nullable fields set to `null` where nothing applies. |
| `fixtures/refused-unknown-field.json` | refused | An idea carries `colour`. The publisher sends states, never colours, so the screen chooses the colour. |
| `fixtures/prod-down.json` | accepted | Prod is down now: its uptime state is `down` and its last record is fresh. |
| `fixtures/stale-source.json` | accepted | The idea source is stale: each idea `asOf` is 40 minutes before `generatedAt`, over twice the 15-minute promise. |
| `fixtures/missing-data.json` | accepted | Prod has no record at all: its uptime state is `unknown`, and `lastRecord`, `worstDay` and `deploys` are `null`. |
| `fixtures/not-measured.json` | accepted | Non-prod has no canary log file: its uptime state is `not-measured`, with no last record and an empty strip. |
| `fixtures/plan-undercurrent.json` | accepted | The plan of undercurrent: eleven steps, step 0 now, step 1 next and the rest later. |
| `fixtures/plan-delivery-probe.json` | accepted | The plan of delivery-probe: add the probe done, run the probe now, prove it on prod next. |
| `fixtures/products.json` | accepted | Two products and two services. The service undercurrent has the domain undercurrent, and delivery-probe has the domain null. The first product has lane null, and the second has a lane with a spend. |
| `fixtures/refused-product-path.json` | refused | A product name is /home/agent/undercurrent. It holds a slash, so the pattern ^[^/]+$ refuses it. |
| `fixtures/snapshot-with-lanes.json` | accepted | A snapshot with a `lanes` block of two lanes ordered by name: `agent-runtime` posted 15 minutes before `generatedAt` and is not silent, `delivery-probe` posted 40 minutes before and is silent. |
| `fixtures/snapshot-with-factory.json` | accepted | A snapshot with a `factory` block: the record of `factory-all-well.json` with `asOf` 15 minutes before `generatedAt`, so it is not stale. |
| `fixtures/lanes/lane-agent-runtime.json` | accepted | A lane record with one blocker, one ask, two pulls, two writers and two bench rows. |
| `fixtures/lanes/lane-minimal.json` | accepted | A lane record whose five lists are empty. |
| `fixtures/lanes/refused-lane-path.json` | refused | The field `now` holds a path under /home/. The text pattern refuses it, and the error names `now`. |
| `fixtures/lanes/refused-lane-unknown-field.json` | refused | The lane record carries `colour`. The poster sends states, never colours, and the error names `colour`. |
| `fixtures/lanes/refused-lane-long-text.json` | refused | The field `goal` holds 81 characters, one over the limit, and the error names `goal`. |
| `fixtures/factory/factory-all-well.json` | accepted | A factory record with a green main, both environments up, a release, three owner items (one with no URL), three tiers and two terminal hosts. |
| `fixtures/factory/factory-main-red.json` | accepted | Main is red with a full run, a push run, their addresses and a head, prod is down, and the first owner item asks for a decision on the red main. |
| `fixtures/factory/factory-minimal.json` | accepted | Nothing is known: main and both environments are `unknown`, the run ids, the run addresses, the head and the release are `null`, and the three lists are empty. |
| `fixtures/factory/factory-old-full-run.json` | accepted | Main is green with a full run that completed on 2026-12-18 and a push run that completed on 2026-12-21, so the full run is old and the push run is new. |
| `fixtures/factory/refused-factory-completed-offset.json` | refused | `fullRunCompletedAt` holds a time with the offset +01:00 and not Z. The pattern refuses it, and the error names `$.main.fullRunCompletedAt`. |
| `fixtures/factory/refused-factory-path.json` | refused | The text of the first owner item holds a path under /home/. The text pattern refuses it, and the error names `.owner[0].text`. |
| `fixtures/factory/refused-factory-unknown-field.json` | refused | The factory record carries `colour`. The poster sends states, never colours, and the error names `colour`. |
| `fixtures/factory/refused-factory-long-text.json` | refused | The field `release` holds 81 characters, one over the limit, and the error names `release`. |
| `fixtures/factory/refused-factory-run-url-other-host.json` | refused | `fullRunUrl` names a run on another host. The pattern refuses it, and the error names `fullRunUrl`. |
| `fixtures/factory/refused-factory-run-url-other-repo.json` | refused | `pushRunUrl` names a run of another repository. The pattern refuses it, and the error names `pushRunUrl`. |

`fixtures/plan-undercurrent.json` holds the plan of undercurrent with eleven steps, and `fixtures/plan-delivery-probe.json` holds the plan of delivery-probe with three steps.

The fixtures here cover the all-well snapshot, the refused unknown field, the four states above and the two plans. Later tickets add the other states.

## Lanes in the snapshot

The top-level list `lanes` holds the newest lane record of each lane, ordered by name. The cockpit adds it to the answer of `GET /api/cockpit/snapshot` when the flag `undercurrent.cockpit-lanes` is on. A snapshot that a publisher posts does not carry it.

- Each item holds every field of the lane record (see [Lane record](#lane-record)) and two more: `asOf` and `silent`. Both fields must be present, and the checker refuses an unknown field.
- `asOf` is a UTC time: the last post of that lane, which is the heartbeat of the lane.
- `silent` is `true` when the lane has made no post for 30 minutes, and `false` otherwise.
- `lanesLeftOut` is a whole number of 1 or more. It is the number of lanes that the cockpit left out of `lanes` to keep its answer at most 64 KiB. The cockpit leaves out the lane with the oldest `asOf` first, so a silent lane goes before a lane that is not silent. The field is there only when the cockpit left out a lane.
- The snapshot schema holds a copy of each lane record definition, under a name that starts with `lane`, such as `laneText` and `lanePull`. A test compares each copy with the definition in `lane-record.schema.json`, so the two cannot differ.

## Platform cards in the snapshot

- A platform card is a service that no plan names. It holds no idea, so its `ideas` list is empty. It has the same layout as a service, and its `features` and `uptime` follow the same rules.
- The server sets `platform` to `true` on each card that it serves. The screen reads only this mark to find a platform card. A service with no mark has no `platform` field, or has it set to `false`.
- The cockpit serves each card after the services that it builds. A card whose name a built service has is not served.
- `cardsLeftOut` is a whole number of 1 or more. It is the number of cards that the cockpit left out to keep its answer at most 64 KiB. The cockpit leaves out cards before any lane. The field is there only when the cockpit left out a card.

## Factory in the snapshot

The top-level object `factory` holds the newest factory record. The cockpit adds it to the answer of `GET /api/cockpit/snapshot` when the flag `undercurrent.cockpit-factory` is on and the store holds a factory record. A snapshot that a publisher posts does not carry it.

- The block holds every field of the factory record (see [Factory record](#factory-record)) and two more: `asOf` and `stale`. Both fields must be present, and the checker refuses an unknown field.
- `asOf` is a UTC time: the last post of the factory, which is its heartbeat. A post of an unchanged record moves `asOf` and stores no new record.
- `stale` is `true` when `asOf` is older than 30 minutes, and `false` otherwise.
- The block counts in the 64 KiB of the answer. The cockpit puts it in before the lanes, so it leaves out lanes and never the factory block.
- The snapshot schema holds a copy of each factory record definition, under a name that starts with `factory`, such as `factoryText` and `factoryTerminal`. A test compares each copy with the definition in `factory-record.schema.json`, so the two cannot differ.

## Lane subject

`lane-subject.schema.json` is the body that Lanes pushes for one product to the registration API of Undercurrent. The BFF check, `LaneSubjectCheck`, has the same rules. It also applies the list of [Texts and links](#texts-and-links) to each title, key and link, and it refuses an owner name. The schema refuses only its listed fragments (`ghp_`, `github_pat_`, `-----BEGIN`, `/home/`, `/Users/`, `~/` and `@`) in `key` and `title`. The BFF check is the stricter one.

A link of a lane subject is an issue or a pull request of a repository in `allowedRepositories` of `text-rules.json`. To add a public repository, send a pull request that adds it there and to the link patterns of the schemas; `text-rules.test.mjs` holds them equal. The link of an agent registration follows the same rule. The route that takes the body is not in this layout yet.

- A document is at most 16 KiB (`x-maxFileBytes`). The checker refuses an unknown field in each object. The body must hold every field except `fieldsReadAt` and the four lists.
- `product` is a slug that matches `slugPattern` of `text-rules.json`. `observedAt` is a UTC time that ends in `Z`.
- `stations` holds the true count of each of the five stations: `received`, `grilling`, `specced`, `delivering` and `live`.
- `requests` holds at most 50 items. A request's `title` holds at most 120 characters, and its `key` at most 60. Neither holds a path, an email or a token.
- A `link` holds at most 80 characters.
- `station` takes the five stations. `band` takes `normal`, `late`, `old` or `unknown`. `sign` takes `ok`, `late`, `old` or `?`.
- `spendCents` is a whole number of 0 or more, or `null`. `currency` is three capital letters, or `null`. The two are `null` together. The schema cannot say that, so `LaneSubjectCheck` refuses a spend that is null beside a currency, and the other way round.
- The snapshot takes the body as the optional list `laneSubjects`. No field of the snapshot holds a station or a request, so the list is new. The body's `schemaVersion` and `observedAt` have the meaning and pattern of the lane record's fields.
- The optional lists `currentWork`, `blockers`, `asks` and `pullRequests` each hold `total` and `items`. `total` is a whole number of 0 or more, and `items` holds at most 10, 5, 5 and 10 entries. An absent list means that its source was not read; a list with `total` 0 means that its source was read and holds none. Each item holds `title` (at most 80 characters) and `link`. A blocker also holds `blockerLink` and `blockerProduct`, a slug.
- When one of the four lists is present, `fieldsReadAt`, the UTC time that Lanes read the lists, is required. `LaneSubjectCheck` checks that rule; the schema states it only in its description. The optional field `writers` has no layout yet, so the checker refuses it as an unknown field.
- The fixtures are in `fixtures/lane-subject/`. The checker accepts `subject-undercurrent.json` and `subject-with-lists.json`. It refuses each `refused-subject-` fixture.

## Lane fixtures

- `fixtures/lane/lane-capabilities.json` is accepted. It is `fixtures/all-well.json` with a product whose lane carries `domains` and `unassigned`.
- `fixtures/lane/refused-lane-agent-name.json` is refused. The name of agent `a1` is `/home/agent/x`, and the agent name pattern refuses the slashes and the path.
- `fixtures/lane/refused-lane-agent-name-token.json` is refused. The name of agent `a1` is `ghp_`, and the agent name pattern refuses the token fragment.
- `fixtures/lane/refused-lane-agent-name-hex.json` is refused. The name of agent `a1` is 40 hexadecimal characters, and the agent name pattern refuses the long hex string.
- `fixtures/lane/refused-lane-capability-id-token.json` is refused. The capability id is `factory/ghp_`, and the capability id pattern refuses the two token looks (`ghp_` and `github_pat_`) and the underscore.
- `fixtures/lane/refused-lane-capability-id-hex.json` is refused. The capability id holds 40 hexadecimal characters, and the capability id pattern refuses the long hex string.
- `fixtures/lane/refused-lane-capability-domain.json` is refused. The capability id is `kore-api/x` in the lane domain `factory`, and the checker refuses a capability id whose part before the slash is not the domain of its lane.

## Lane record

`lane-record.schema.json` is the body that a lane posts to `/api/cockpit/lanes` of Undercurrent. The checker is the same: `check.mjs` reads the schema, and the schema names its own file in `x-schemaFile` for the error of an unknown field. The workflow `.github/workflows/cockpit-lane-post.yml` checks a record with `check-cli.mjs` before it posts the record with its OIDC token.

- A document is at most 16 KiB (`x-maxFileBytes`). A text field holds at most 80 characters.
- A text field holds none of these strings: `ghp_`, `github_pat_`, `-----BEGIN`, `/home/`, `/Users/`, `~/`. The pattern of the `text` definition refuses them, and the error names the field.
- The checker refuses an unknown field, at the root and in each list item. Every field must be present. `sinceHours`, `startMs`, `memoryMb` and `waitingOn` take `null` when there is no value.
- `name`, an ask's `to`, a pull's `waitingOn` and a writer's `name` are slugs that match `slugPattern` of `text-rules.json`.
- A pull `url` is a pull of `https://github.com/corekraft/kore/pull/` and a number.
- Each list has a cap: `blockers` 5, `asks` 5, `pulls` 10, `writers` 10 and `bench` 20.
- `checks` takes `passing`, `failing`, `running` or `none`. A writer's `runtime` takes `host` or `sandbox`, its `state` takes `working`, `done`, `failed` or `stopped`, and its `outcome` takes `none`, `merged`, `sent-back` or `failed`.

## Factory record

`factory-record.schema.json` is the body that the factory posts to the ingest API of Undercurrent. It holds one redacted record of the state of main, the environments, the release and the wait on the owner. The checker is the same as for the lane record. The workflow `.github/workflows/cockpit-factory-post.yml` checks a record with `check-cli.mjs` and then with `check-factory-redaction.mjs` before it posts the record with its OIDC token.

Between the check and the post, the workflow reads `/api/tiles` on the public names of nonprod and prod, and writes its reading into `envs`. That reading replaces the value of the sender. `up` is a 200 answer with a numeric `seq`, `down` is a 5xx answer, and each other result is `unknown`, also a connection failure. Fixtures are in `fixtures/factory/`, so the test that reads each `*.json` of `fixtures/` as a snapshot does not see them.

- A document is at most 16 KiB (`x-maxFileBytes`). A text field holds at most 80 characters.
- A text field holds none of these strings: `ghp_`, `github_pat_`, `-----BEGIN`, `/home/`, `/Users/`, `~/`, `@`. The pattern of the text definitions refuses them, and the error names the field. The record holds no path, no inbox text, no token, no email address and no owner name.
- The checker refuses an unknown field, at the root, in `main`, `envs` and `totals`, and in each list item. Every field must be present, except `fullRunCompletedAt` and `pushRunCompletedAt` in `main`. A record may omit those two, so a record stored before they existed stays valid. `fullRun`, `pushRun`, `fullRunUrl`, `pushRunUrl`, `headSha`, `release`, an owner item's `url` and the two completion times take `null` when there is no value.
- `fullRunCompletedAt` and `pushRunCompletedAt` are the times at which the full run and the push run completed. They are UTC times that end in `Z`, the same form as `checkedAt`.
- `main.state` takes `green`, `red` or `unknown`. `envs.nonprod` and `envs.prod` take `up`, `down` or `unknown`.
- `fullRun` and `pushRun` hold run ids: digits only (pattern `^[0-9]+$`), at most 20. `headSha` is 8 lowercase hex characters. `observedAt` and `checkedAt` are UTC times that end in `Z`.
- `fullRunUrl` and `pushRunUrl` are the addresses of those runs: `https://github.com/corekraft/kore/actions/runs/` and a number, at most 80 characters.
- An owner item `url` is an issue or a pull of `https://github.com/corekraft/kore/` and a number.
- A `tier` and a terminal `host` are slugs that match `slugPattern` of `text-rules.json`. The counts are whole numbers of 0 or more.
- Each list has a cap: `owner` 10, `ticketsByTier` 20 and `terminals` 4.

## Sandbox report

`sandbox-report.schema.json` is the body that an agent sandbox posts to the registration API of Undercurrent, behind the flag `undercurrent.cockpit-sandboxes`. The BFF check, `SandboxReportCheck`, has the same rules. A report holds `schemaVersion` 1, `kind` `sandbox`, `observedAt`, `product`, `lane`, `sandbox`, `state` and `workItem`, and no other field. The state takes `working`, `waiting`, `checked`, `refused`, `failed`, `suspended` or `ended`. The work item holds one `link`, an issue or a pull request of an allowed repository. A document is at most 16 KiB.

The snapshot takes the newest report of each sandbox as the optional list `sandboxes`, with `total` and at most 20 `items`. A sandbox whose newest report says `ended`, or with no report for 24 hours, is left out. Each item is `stale` from 90 minutes of silence.
