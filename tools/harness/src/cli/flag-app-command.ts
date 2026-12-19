import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { flagAppClient } from "./flag-app-client.js";
import { audienceCallOf, subjectRefOf } from "./flag-app-audience.js";
import { declareCallOf } from "./flag-app-declare.js";
import { runHoldSync } from "./flag-app-hold-sync.js";
import { runRestore } from "./flag-app-restore.js";
import {
  connectionOf,
  FAILED,
  optionOf,
  printOutcome,
  printRefusal,
  sendCall,
  settingProblem,
} from "./flag-app-support.js";

const STATUS_USAGE = "Run `harness flag app status --app <app> --flag <flag>`.";

const flagAppHelp: CommandHelp = {
  purpose:
    "Reads, declares, sets the audience of, restores and hold-syncs app flags in the flag service, the service that holds each app's flag state, stages and holds. Every flag app command goes through one client that sends the service's base URL and bearer token, and that prints a refusal with its code and a next step. The base URL and the token come from KORE_FLAG_SERVICE_URL and KORE_FLAG_SERVICE_TOKEN; the token is never printed. `status` prints one flag as JSON: its stage, revision and clock start. `declare` declares one staged flag and prints the flag that the service stores. `audience` puts one named user on a flag's audience until its end time, reads the user's raw sign-in subject from stdin, and prints only the keyed subject_ref that the service answers. `restore` returns a held flag to an earlier stage and prints the flag that the service answers, then writes one flag.stage-changed event to the ledger. `hold-sync` reads the owner's hold all comments on the owner-items issue through gh, and sends the standing hold all state to the flag service, which stores it.",
  when: "To read the stage and revision of an app flag in the flag service, or to read its clock start before counting a stage's time. To declare a staged flag in the flag service. To put one named user on a staged flag's audience. To return a held flag to an earlier stage. To send the owner's hold all state to the flag service.",
  whenNot:
    "To read the flags that an app declares in its repository: use harness flag progress. To move a flag forward through its stages: no flag app command does that yet. To hold one flag: no flag app command does that, because hold-sync sets the hold all state for every flag.",
  flags: {
    app: "The app that owns the flag, as the flag service names it, such as checkout.",
    flag: "The flag's name within that app, such as new-cart.",
    source:
      "Where the flag's state lives: file, for a copy that does not serve, or service. Required by declare.",
    owner:
      "The owner of the flag, as the flags manifest names it. Required by declare.",
    "safety-pattern":
      "The safety pattern that the flag declares, such as dark-launched. Required by declare.",
    "expires-on":
      "The date on which the flag expires, such as 2027-01-31. Required by declare.",
    digest:
      "The digest of the flag's declaration, such as sha256:0a1b2c. Required by declare.",
    reason:
      "Why the write is made. The service keeps it in the flag's history. Required by declare, audience and restore.",
    "ends-at":
      "The time at which the named user leaves the audience, such as 2027-01-31T00:00:00Z. Required by audience.",
    "base-revision":
      "The revision of the flag that you read, such as 7. The service refuses the call when the flag has moved on. Required by audience and restore.",
    "to-stage":
      "The stage that the held flag returns to, such as 1, as a whole number. The service refuses the call when that stage is not on the flag's record. Required by restore.",
  },
  operand:
    "The flag app command to run: `status`, `declare`, `audience`, `restore` or `hold-sync`.",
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
        "harness flag app restore --app checkout --flag new-cart --to-stage 1 --base-revision 7 --reason 'roll the cart flag back'",
      shows:
        "the restored flag as one JSON object on stdout, with its stage and revision, and one flag.stage-changed event in the ledger",
    },
    {
      command: "harness flag app hold-sync",
      shows:
        "the hold all state that the service stores as one JSON object on stdout, with its standing and checked_at",
    },
  ],
  exits: [
    { code: 0, meaning: "the flag or the subject_ref is printed as JSON" },
    {
      code: 1,
      meaning:
        "refused and nothing is printed to stdout: a missing option, a --to-stage or --base-revision that is not a whole number, no subject on stdin, KORE_FLAG_SERVICE_URL or KORE_FLAG_SERVICE_TOKEN, an unknown command, the service refused the call or cannot be reached, or gh cannot read the owner's comments for hold-sync",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "status calls GET /api/v1/apps/{app}/flags/{flag} on the flag service and writes nothing. declare calls PUT /api/v1/apps/{app}/flags/{flag} on the flag service with an Idempotency-Key. audience calls PUT /api/v1/apps/{app}/flags/{flag}/audience on the flag service with an Idempotency-Key and the raw subject from stdin, which the service keys. restore calls POST /api/v1/apps/{app}/flags/{flag}/restore on the flag service with an Idempotency-Key, and after a 200 it writes one flag.stage-changed event to the ledger. hold-sync reads the comments of the owner-items issue through gh and calls PUT /api/v1/hold-all on the flag service with an Idempotency-Key. Only restore writes to the ledger, and none writes a file.",
  },
  seeAlso: ["flag progress", "flag activate"],
};

export const flagApp: Command = {
  help: flagAppHelp,
  summary:
    "read or declare one app flag in the flag service; `flag app status` reads it and `flag app declare` declares it",
  operand: "command",
  options: {
    app: "string",
    flag: "string",
    source: "string",
    owner: "string",
    "safety-pattern": "string",
    "expires-on": "string",
    digest: "string",
    reason: "string",
    "ends-at": "string",
    "base-revision": "string",
    "to-stage": "string",
  },
  run: (context) => runFlagApp(context),
};

const SUBCOMMANDS: Record<
  string,
  (context: CommandContext) => Promise<number>
> = {
  status: runStatus,
  declare: runDeclare,
  audience: runAudience,
  restore: runRestore,
  "hold-sync": runHoldSync,
};

async function runFlagApp(context: CommandContext): Promise<number> {
  const { deps, operand } = context;
  if (operand === undefined) {
    deps.stderr(
      "Name the flag app command. `status`, `declare` and `audience` are the commands now. Run `harness flag app --help` to see the commands.\n",
    );
    return FAILED;
  }
  const run = Object.hasOwn(SUBCOMMANDS, operand)
    ? SUBCOMMANDS[operand]
    : undefined;
  if (run === undefined) {
    deps.stderr(
      `No flag app command named "${operand}". Run \`harness flag app --help\` to see the commands.\n`,
    );
    return FAILED;
  }
  return run(context);
}

async function runStatus(context: CommandContext): Promise<number> {
  const { deps } = context;
  const app = optionOf(context, "app");
  if (app === undefined) {
    deps.stderr(`Missing --app. ${STATUS_USAGE}\n`);
    return FAILED;
  }
  const flag = optionOf(context, "flag");
  if (flag === undefined) {
    deps.stderr(`Missing --flag. ${STATUS_USAGE}\n`);
    return FAILED;
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  return printOutcome(
    context,
    await flagAppClient(connectionOf(deps.env)).read(app, flag),
  );
}

async function runDeclare(context: CommandContext): Promise<number> {
  const { deps } = context;
  const call = declareCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call);
}

async function runAudience(context: CommandContext): Promise<number> {
  const { deps } = context;
  const subject = (await deps.stdin()).trim();
  const call = audienceCallOf((key) => optionOf(context, key), subject);
  if ("problem" in call) {
    deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  const outcome = await flagAppClient(connectionOf(deps.env)).write(
    call.route,
    call.body,
  );
  if (!outcome.ok) {
    return printRefusal(context, outcome.refusal);
  }
  const ref = subjectRefOf(outcome.body);
  if (ref === undefined) {
    deps.stderr(
      "The flag service answered without a subject_ref, so nothing is printed. Check the audience call of the flag service, then run the command again.\n",
    );
    return FAILED;
  }
  deps.stdout(`${JSON.stringify({ subject_ref: ref })}\n`);
  return 0;
}
