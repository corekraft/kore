import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const flagAppHelp: CommandHelp = {
  purpose:
    "Reads, declares, sets the audience of, moves, restores, undoes, holds, resumes, hold-syncs, retries and records app flags in the flag service, the service that holds each app's flag state, stages and holds. Every flag app command goes through one client that sends the service's base URL and bearer token, and that prints a refusal with its code and a next step. The base URL and the token come from KORE_FLAG_SERVICE_URL and KORE_FLAG_SERVICE_TOKEN; the token is never printed. `status` prints one flag as JSON: its stage, revision and clock start. `declare` declares one staged flag and prints the flag that the service stores. `audience` puts one named user on a flag's audience until its end time, reads the user's raw sign-in subject from stdin, and prints only the keyed subject_ref that the service answers. `advance` moves a staged flag up, to the next stage or to the stage that --to-stage names. `return` moves it back to the stage that --to-stage names, and 0 turns it off. Each advance or return prints the service's answer as JSON and writes one flag.stage-changed event to the ledger, once for its change_id. `restore` returns a held flag to an earlier stage and prints the flag that the service answers, then writes one flag.stage-changed event to the ledger. `undo` takes back the change that --change-id names, which is the latest change of the flag, and prints the service's answer as JSON, whose change_id is the new undo row. It then writes one flag.stage-changed event to the ledger, once for that change_id. `hold` places a hold on one flag, or on the whole app when no --flag is given, and prints the service's answer as JSON, with its change_id as the hold id. `resume` releases a hold by its id and prints the service's answer as JSON. Neither writes a ledger event. `hold-sync` reads the owner's hold all comments on the owner-items issue through gh, and sends the standing hold all state to the flag service, which stores it. `retry` sends a retry of a stage change to the flag service and prints the service's answer as JSON, then writes one flag.stage-changed event to the ledger, once for its change_id. `sync-events` reads the history of one flag and writes each flag.stage-changed event that a stage change missed, once for each change_id. It prints how many events it wrote and how many were already present. `stage-record` sends one stage record of a flag, with its stage, digest, verdict, source, reference and counts, and prints the stored record as JSON. It writes no ledger event, because a stage record is not a stage change. `notices` reads the open return notices of one app from the flag service. For each one it writes a comment on the rollout ticket that --rollout-ticket names, unless the ticket already holds a comment for it, and it prints one JSON line for each notice, with its mirror: commented or present. It writes no ledger event. `follow` reads the open return notices of one app from the flag service, and the series file that --series-file names, a JSON array of {flag, stage, result}. For each flag it returns the flag when it has an open notice, writes a would return comment on the rollout ticket that --rollout-ticket names when the series result of the flag is failed, and opens a 7 day ticket through gh for the flag's stage, and it prints one JSON line for each action. The service enforces the role, the order, the proof and the hold; the command decides none of them. " +
    MARKER_AUTHORS_HELP +
    " A local overlay that cannot be read, or a repo root that cannot be found, refuses flag app notices and flag app follow with the flag on or off.",
  when: "To read the stage and revision of an app flag in the flag service, or to read its clock start before counting a stage's time. To declare a staged flag in the flag service. To put one named user on a staged flag's audience. To advance a staged flag to its next stage, or return it to an earlier stage, once the service holds the proof that the change needs. To return a held flag to an earlier stage. To take back the latest change of an app flag, such as an advance, an audience change or a retry, once the service holds the change_id of that change. To place a hold on a flag or on a whole app. To release a hold by its id. To send the owner's hold all state to the flag service. To retry a flag's stage change in the flag service, as the platform-agent or the lane-agent. To write a flag.stage-changed event that a stage change saved in the flag service but did not write to the ledger. To record the verdict and the counts of a staged flag's stage, as the platform-agent. To mirror the open return notices of one app onto its rollout ticket, so that the flag owner role sees each one. To follow the open return notices and the series of one app: to return a flag that has an open notice, write its would return comment and open its 7 day ticket.",
  whenNot:
    "To read the flags that an app declares in its repository: use harness flag progress.",
  flags: {
    app: "The app that owns the flag, as the flag service names it, such as checkout.",
    flag: "The flag's name within that app, such as new-cart. Optional for hold: without it, the hold covers the whole app.",
    "change-id":
      "The change_id of the latest change of the flag, which the service sent with that change, such as 42. Required by undo.",
    source:
      "Where the flag's state lives: file, for a copy that does not serve, or service. Required by declare.",
    owner:
      "The owner of the flag, as the flags manifest names it. Required by declare.",
    "safety-pattern":
      "The safety pattern that the flag declares, such as dark-launched. Required by declare.",
    "expires-on":
      "The date on which the flag expires, such as 2027-01-31. Required by declare.",
    digest:
      "The digest of the flag's declaration, such as sha256:0a1b2c. Required by declare and stage-record. The flag app status command prints it.",
    reason:
      "Why the write is made. The service keeps it in the change history. Required by declare, audience, advance, return, restore, undo, hold, resume, retry and stage-record.",
    lane: "The lane that the hold names, such as checkout-lane. Optional for hold.",
    "hold-id":
      "The id of the hold to release, as the hold answer names it in change_id, such as 7. Required by resume.",
    "ends-at":
      "The time at which the named user leaves the audience, such as 2027-01-31T00:00:00Z. Required by audience.",
    "base-revision":
      "The revision of the flag that you read, such as 7. The service refuses the call when the flag has moved on. Required by audience, advance, return, restore, undo and retry.",
    "to-stage":
      "The stage that the flag moves to, such as 2. Required by return. Optional for advance, where it names the stage that the flag moves to. For restore, the held flag returns to that stage, as a whole number. The service refuses the call when that stage is not on the flag's record.",
    "stage-record-id":
      "The id of the stage record whose return notice the return closes, such as 12. Optional for return.",
    stage: "The stage of the record, such as 2. Stage 0 is valid.",
    verdict: "confirmed, refuted or inconclusive. The service checks it.",
    "record-source": "Source: live-run, owner-waiver or platform-window.",
    reference: "The evidence, such as a run name or an issue.",
    "treated-users": "Treated users, as a whole number, such as 7.",
    "treated-bad-users": "Treated users with a bad outcome, such as 1.",
    "control-users": "Control users, as a whole number, such as 7.",
    "control-bad-users": "Control users with a bad outcome, such as 0.",
    "evaluation-errors":
      "none, or group:kind pairs, such as treated:parse_error.",
    "rollout-ticket":
      "The rollout ticket that each open return notice is mirrored to, as a whole number above 0, such as 7. Required by notices and follow.",
    "series-file":
      "The path of the series file, a JSON array of {flag, stage, result}, such as series.json. Required by follow.",
  },
  operand:
    "The flag app command to run: `status`, `declare`, `audience`, `advance`, `return`, `restore`, `undo`, `hold`, `resume`, `hold-sync`, `retry`, `sync-events`, `stage-record`, `notices` or `follow`.",
  examples: [
    {
      command: "harness flag app status --app checkout --flag new-cart",
      shows:
        "the flag as one JSON object on stdout, with its stage, revision and clock_starts_at",
    },
    {
      command:
        "harness flag app declare --app checkout --flag new-cart --source service --owner checkout-owner --safety-pattern dark-launched --expires-on 2027-01-31 --digest sha256:0a1b2c --reason 'declare the cart flag'",
      shows:
        "the declared flag as one JSON object on stdout, with its stage and revision",
    },
    {
      command:
        "harness flag app audience --app checkout --flag new-cart --ends-at 2027-01-31T00:00:00Z --reason 'test user for the cart check' --base-revision 7 < subject.txt",
      shows:
        'the keyed reference as one JSON object, such as {"subject_ref":"sr_7f3a90c2"}',
    },
    {
      command:
        "harness flag app advance --app checkout --flag new-cart --reason 'the cart check passed' --base-revision 7 --to-stage 2",
      shows:
        "the service answer as one JSON object on stdout, with its change_id, and one flag.stage-changed event in the ledger",
    },
    {
      command:
        "harness flag app return --app checkout --flag new-cart --reason 'the cart check failed' --base-revision 8 --to-stage 0",
      shows:
        "the service answer as one JSON object on stdout, with its change_id, and one flag.stage-changed event in the ledger",
    },
    {
      command:
        "harness flag app restore --app checkout --flag new-cart --to-stage 1 --base-revision 7 --reason 'roll the cart flag back'",
      shows:
        "the restored flag as one JSON object on stdout, with its stage and revision, and one flag.stage-changed event in the ledger",
    },
    {
      command:
        "harness flag app undo --app checkout --flag new-cart --reason 'the advance broke the cart check' --base-revision 8 --change-id 42",
      shows:
        "the service answer as one JSON object on stdout, with its change_id, and one flag.stage-changed event in the ledger",
    },
    {
      command:
        "harness flag app hold --app checkout --flag new-cart --lane checkout-lane --reason 'the signal went red'",
      shows:
        "the service answer as one JSON object on stdout, with its change_id, which is the hold id",
    },
    {
      command:
        "harness flag app resume --hold-id 7 --reason 'the signal is green again'",
      shows: "the release as one JSON object on stdout, with its hold_id",
    },
    {
      command: "harness flag app hold-sync",
      shows:
        "the hold all state that the service stores as one JSON object on stdout, with its standing and checked_at",
    },
    {
      command:
        "harness flag app retry --app checkout --flag new-cart --reason 'retry the cart stage change' --base-revision 8",
      shows:
        "the service answer as one JSON object on stdout, with its change_id, and one flag.stage-changed event in the ledger",
    },
    {
      command: "harness flag app sync-events --app checkout --flag new-cart",
      shows:
        'the counts as one JSON object on stdout, such as {"written":1,"present":3}, and one flag.stage-changed event in the ledger for each missing change',
    },
    {
      command:
        "harness flag app stage-record --app checkout --flag new-cart --reason 'record the cart check verdict' --stage 2 --digest sha256:0a1b2c --verdict confirmed --record-source live-run --reference run-4417 --treated-users 7 --treated-bad-users 0 --control-users 7 --control-bad-users 1 --evaluation-errors none",
      shows:
        "the stored stage record as one JSON object on stdout, with its id and no change_id",
    },
    {
      command: "harness flag app notices --app checkout --rollout-ticket 7",
      shows:
        "one JSON line on stdout for each open return notice, with its mirror, commented with its url, or present when the rollout ticket already holds it",
    },
    {
      command:
        "harness flag app follow --app checkout --rollout-ticket 7 --series-file series.json",
      shows:
        "one JSON line on stdout for each action: return, would-return or stage-clock, with its flag, its stage and its result",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the flag, the subject_ref, the service answer of a stage change, the stored stage record, the counts of sync-events, the mirror line of each open return notice or the action line of each flag that follow acts on is printed as JSON",
    },
    {
      code: 1,
      meaning:
        "refused and nothing is printed to stdout: a missing option, a --to-stage, --base-revision, --change-id, --hold-id, --stage-record-id, --stage or count that is not a whole number, a --rollout-ticket that is not a whole number above 0, an --evaluation-errors pair that is not group:kind, no subject on stdin, KORE_FLAG_SERVICE_URL or KORE_FLAG_SERVICE_TOKEN, an unknown command, the service refused the call or cannot be reached, or gh cannot read the owner's comments for hold-sync. A stage change that the service saved, but whose flag.stage-changed event is not written, prints the service answer on stdout and exits 1. A return notice that gh cannot mirror stops notices: the lines of the notices before it are on stdout, and it exits 1. With marker-known-authors on, a missing ownerLogin stops notices or follow before any line is printed, and a return notice whose comment author cannot be read stops notices with the same exit 1, naming the notice on stderr. A return that the service does not accept makes follow exit 1 after it prints its lines, and a gh call that fails stops follow with the lines before it on stdout.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "status calls GET /api/v1/apps/{app}/flags/{flag} on the flag service and writes nothing. declare calls PUT /api/v1/apps/{app}/flags/{flag} on the flag service with an Idempotency-Key. audience calls PUT /api/v1/apps/{app}/flags/{flag}/audience on the flag service with an Idempotency-Key and the raw subject from stdin, which the service keys. advance calls POST /api/v1/apps/{app}/flags/{flag}/advance and return calls POST /api/v1/apps/{app}/flags/{flag}/return, each with an Idempotency-Key. After a saved stage change, advance and return append one flag.stage-changed event to the shared ledger, once for each change_id. restore calls POST /api/v1/apps/{app}/flags/{flag}/restore on the flag service with an Idempotency-Key, and after a 200 it writes one flag.stage-changed event to the ledger. undo calls POST /api/v1/apps/{app}/flags/{flag}/undo on the flag service with an Idempotency-Key, and after a saved change it appends one flag.stage-changed event to the shared ledger, once for the change_id of the answer. hold calls POST /api/v1/holds on the flag service with an Idempotency-Key and writes no ledger event. resume calls DELETE /api/v1/holds/{id} on the flag service with an Idempotency-Key and writes no ledger event. hold-sync reads the comments of the owner-items issue through gh and calls PUT /api/v1/hold-all on the flag service with an Idempotency-Key. retry calls POST /api/v1/apps/{app}/flags/{flag}/retry on the flag service with an Idempotency-Key, and after a saved change it appends one flag.stage-changed event to the shared ledger, once for the change_id of the answer. sync-events calls GET /api/v1/apps/{app}/flags/{flag}/history on the flag service with no Idempotency-Key, and writes one flag.stage-changed event to the ledger for each stage change row that has none. stage-record calls POST /api/v1/apps/{app}/flags/{flag}/stage-records on the flag service with an Idempotency-Key and writes no ledger event. notices calls GET /api/v1/apps/{app}/return-notices on the flag service with no Idempotency-Key, and for each open return notice it creates one comment on the rollout ticket through gh, unless the ticket already holds a comment for it, and writes no ledger event. follow reads the series file, then calls GET /api/v1/apps/{app}/return-notices and GET /api/v1/apps/{app}/flags/{flag} on the flag service with no Idempotency-Key. It returns a flag that has an open notice with POST /api/v1/apps/{app}/flags/{flag}/return and an Idempotency-Key, writes a would return comment on the rollout ticket through gh for a flag whose series result is failed, and opens a 7 day ticket through gh. status, declare, audience, stage-record, notices and follow write no file and open no ledger.",
  },
  seeAlso: ["flag progress", "flag activate"],
};
