import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import {
  flagAppClient,
  type FlagAppConnection,
  type FlagAppOutcome,
  type Refusal,
} from "./flag-app-client.js";
import { audienceCallOf, subjectRefOf } from "./flag-app-audience.js";
import { declareCallOf } from "./flag-app-declare.js";

const FAILED = 1;
const URL_VARIABLE = "KORE_FLAG_SERVICE_URL";
const TOKEN_VARIABLE = "KORE_FLAG_SERVICE_TOKEN";
const STATUS_USAGE = "Run `harness flag app status --app <app> --flag <flag>`.";

const flagAppHelp: CommandHelp = {
  purpose:
    "Reads, declares and sets the audience of app flags in the flag service, the service that holds each app's flag state, stages and holds. Every flag app command goes through one client that sends the service's base URL and bearer token, and that prints a refusal with its code and a next step. The base URL and the token come from KORE_FLAG_SERVICE_URL and KORE_FLAG_SERVICE_TOKEN; the token is never printed. `status` prints one flag as JSON: its stage, revision and clock start. `declare` declares one staged flag and prints the flag that the service stores. `audience` puts one named user on a flag's audience until its end time, reads the user's raw sign-in subject from stdin, and prints only the keyed subject_ref that the service answers.",
  when: "To read the stage and revision of an app flag in the flag service, or to read its clock start before counting a stage's time. To declare a staged flag in the flag service. To put one named user on a staged flag's audience.",
  whenNot:
    "To read the flags that an app declares in its repository: use harness flag progress. To move a flag through its stages or hold it: no flag app command does that yet.",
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
      "Why the write is made. The service keeps it in the flag's history. Required by declare and audience.",
    "ends-at":
      "The time at which the named user leaves the audience, such as 2027-01-31T00:00:00Z. Required by audience.",
    "base-revision":
      "The revision of the flag that you read, such as 7. The service refuses the call when the flag has moved on. Required by audience.",
  },
  operand: "The flag app command to run: `status`, `declare` or `audience`.",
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
        "echo \"$SIGN_IN_SUBJECT\" | harness flag app audience --app checkout --flag new-cart --ends-at 2027-01-31T00:00:00Z --reason 'test user for the cart check' --base-revision 7",
      shows:
        'the keyed reference as one JSON object, such as {"subject_ref":"sr_7f3a90c2"}',
    },
  ],
  exits: [
    { code: 0, meaning: "the flag or the subject_ref is printed as JSON" },
    {
      code: 1,
      meaning:
        "refused and nothing is printed to stdout: a missing option, no subject on stdin, KORE_FLAG_SERVICE_URL or KORE_FLAG_SERVICE_TOKEN, an unknown command, the service refused the call or cannot be reached",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "status calls GET /api/v1/apps/{app}/flags/{flag} on the flag service and writes nothing. declare calls PUT /api/v1/apps/{app}/flags/{flag} on the flag service with an Idempotency-Key. audience calls PUT /api/v1/apps/{app}/flags/{flag}/audience on the flag service with an Idempotency-Key and the raw subject from stdin, which the service keys. None writes a file nor opens a ledger.",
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
  },
  run: (context) => runFlagApp(context),
};

async function runFlagApp(context: CommandContext): Promise<number> {
  const { deps, operand } = context;
  if (operand === undefined) {
    deps.stderr(
      "Name the flag app command. `status`, `declare` and `audience` are the commands now. Run `harness flag app --help` to see the commands.\n",
    );
    return FAILED;
  }
  if (operand === "declare") {
    return runDeclare(context);
  }
  if (operand === "audience") {
    return runAudience(context);
  }
  if (operand !== "status") {
    deps.stderr(
      `No flag app command named "${operand}". Run \`harness flag app --help\` to see the commands.\n`,
    );
    return FAILED;
  }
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
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  return printOutcome(
    context,
    await flagAppClient(connectionOf(deps.env)).write(call.route, call.body),
  );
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

function connectionOf(env: Readonly<Record<string, string | undefined>>) {
  const connection: FlagAppConnection = {
    baseUrl: trimmed(env[URL_VARIABLE] ?? ""),
    token: trimmed(env[TOKEN_VARIABLE] ?? ""),
    fetch: globalThis.fetch,
    newKey: () => crypto.randomUUID(),
  };
  return connection;
}

function printOutcome(
  context: CommandContext,
  outcome: FlagAppOutcome,
): number {
  if (outcome.ok) {
    context.deps.stdout(`${JSON.stringify(outcome.body)}\n`);
    return 0;
  }
  return printRefusal(context, outcome.refusal);
}

function printRefusal(context: CommandContext, refusal: Refusal): number {
  const { deps, json } = context;
  const next = nextStepOf(refusal);
  if (json) {
    deps.stderr(
      `${JSON.stringify({ code: refusal.code, message: refusal.message, next })}\n`,
    );
  } else {
    deps.stderr(`${refusal.code}: ${refusal.message}\n${next}\n`);
  }
  return FAILED;
}

function nextStepOf(refusal: Refusal): string {
  if (refusal.status === 401 || refusal.status === 403) {
    return `Next: set ${TOKEN_VARIABLE} to a token that the flag service accepts, then run the command again.`;
  }
  if (refusal.code === "UNREACHABLE") {
    return `Next: check ${URL_VARIABLE} and the network, then run the command again.`;
  }
  if (refusal.retry) {
    return "Next: wait, then run the same command again.";
  }
  return "Next: change the call to match the message, then run the command again.";
}

function settingProblem(
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  if (trimmed(env[URL_VARIABLE] ?? "") === "") {
    return `${URL_VARIABLE} is not set. Set it to the flag service's address, such as https://flags.example.test, then run the command again.`;
  }
  if (trimmed(env[TOKEN_VARIABLE] ?? "") === "") {
    return `${TOKEN_VARIABLE} is not set. Set it to a bearer token that the flag service accepts, then run the command again.`;
  }
  return undefined;
}

function optionOf(context: CommandContext, key: string): string | undefined {
  const value = context.options[key];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function trimmed(value: string): string {
  return value.trim().replace(/\/+$/, "");
}
