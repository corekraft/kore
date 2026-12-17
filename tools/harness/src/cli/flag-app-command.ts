import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import {
  flagAppClient,
  type FlagAppConnection,
  type FlagAppOutcome,
  type Refusal,
} from "./flag-app-client.js";

const FAILED = 1;
const URL_VARIABLE = "KORE_FLAG_SERVICE_URL";
const TOKEN_VARIABLE = "KORE_FLAG_SERVICE_TOKEN";
const STATUS_USAGE = "Run `harness flag app status --app <app> --flag <flag>`.";

const flagAppHelp: CommandHelp = {
  purpose:
    "Reads app flags from the flag service, the service that holds each app's flag state, stages and holds. Every flag app command goes through one client that sends the service's base URL and bearer token, and that prints a refusal with its code and a next step. The base URL and the token come from KORE_FLAG_SERVICE_URL and KORE_FLAG_SERVICE_TOKEN; the token is never printed. `status` prints one flag as JSON: its stage, revision and clock start.",
  when: "To read the stage and revision of an app flag in the flag service, or to read its clock start before counting a stage's time.",
  whenNot:
    "To read the flags that an app declares in its repository: use harness flag progress. To change a flag: no flag app command changes one yet.",
  flags: {
    app: "The app that owns the flag, as the flag service names it, such as checkout.",
    flag: "The flag's name within that app, such as new-cart.",
  },
  operand: "The flag app command to run. `status` is the only command now.",
  examples: [
    {
      command: "harness flag app status --app checkout --flag new-cart",
      shows:
        "the flag as one JSON object on stdout, with its stage, revision and clock_starts_at",
    },
  ],
  exits: [
    { code: 0, meaning: "the flag is printed as JSON" },
    {
      code: 1,
      meaning:
        "refused and nothing is printed to stdout: a missing --app, --flag, KORE_FLAG_SERVICE_URL or KORE_FLAG_SERVICE_TOKEN, an unknown command, the service refused the call or cannot be reached",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "calls GET /api/v1/apps/{app}/flags/{flag} on the flag service; writes no file and opens no ledger",
  },
  seeAlso: ["flag progress", "flag activate"],
};

export const flagApp: Command = {
  help: flagAppHelp,
  summary:
    "read one app flag from the flag service, read-only; `flag app status --app <app> --flag <flag>` is the command now",
  operand: "command",
  options: { app: "string", flag: "string" },
  run: (context) => runFlagApp(context),
};

async function runFlagApp(context: CommandContext): Promise<number> {
  const { deps, operand } = context;
  if (operand === undefined) {
    deps.stderr(
      "Name the flag app command. `status` is the only one now. Run `harness flag app --help` to see the commands.\n",
    );
    return FAILED;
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
  const connection: FlagAppConnection = {
    baseUrl: trimmed(deps.env[URL_VARIABLE] ?? ""),
    token: trimmed(deps.env[TOKEN_VARIABLE] ?? ""),
    fetch: globalThis.fetch,
    newKey: () => crypto.randomUUID(),
  };
  return printOutcome(context, await flagAppClient(connection).read(app, flag));
}

function printOutcome(
  context: CommandContext,
  outcome: FlagAppOutcome,
): number {
  const { deps, json } = context;
  if (outcome.ok) {
    deps.stdout(`${JSON.stringify(outcome.body)}\n`);
    return 0;
  }
  const { refusal } = outcome;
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
