import { readerAppToken } from "../session/index.js";
import type {
  CliDeps,
  Command,
  CommandContext,
  CommandHelp,
} from "../runtime/index.js";

const RESOURCES = ["core", "graphql"] as const;
const READER = "kore-reader";
const CURRENT_LOGIN = "current login";
const RATE_LIMIT_FILTER = ".resources | {core, graphql}";
const REFUSED = 2;
const FAILED = 1;

interface Bucket {
  readonly limit: number;
  readonly remaining: number;
  readonly used: number;
  readonly reset: number;
}
type Reading = Readonly<Record<(typeof RESOURCES)[number], Bucket>>;
interface Readings {
  readonly currentLogin: Reading;
  readonly reader: Reading;
}

const isBucket = (value: unknown): value is Bucket =>
  typeof value === "object" &&
  value !== null &&
  ["limit", "remaining", "used", "reset"].every(
    (key) => typeof (value as Record<string, unknown>)[key] === "number",
  );

function readingOf(text: string): Reading | undefined {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return RESOURCES.every((name) => isBucket(parsed[name]))
      ? (parsed as unknown as Reading)
      : undefined;
  } catch {
    return undefined;
  }
}

function readingsOf(text: string): Readings | undefined {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const currentLogin = readingOf(JSON.stringify(parsed["currentLogin"]));
    const reader = readingOf(JSON.stringify(parsed["reader"]));
    return currentLogin === undefined || reader === undefined
      ? undefined
      : { currentLogin, reader };
  } catch {
    return undefined;
  }
}

function environmentOf(
  deps: CliDeps,
  extra: Record<string, string>,
): Record<string, string> {
  const own = Object.entries(deps.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  );
  return { ...Object.fromEntries(own), ...extra };
}

async function read(
  deps: CliDeps,
  who: string,
  extra: Record<string, string>,
): Promise<Reading | string> {
  const found = await deps.runner.run(
    "gh",
    ["api", "rate_limit", "--jq", RATE_LIMIT_FILTER],
    { env: environmentOf(deps, extra) },
  );
  const reading = found.code === 0 ? readingOf(found.stdout) : undefined;
  return (
    reading ??
    `Could not read the API limit of the ${who} (${found.stderr.trim() || `exit code ${found.code}`}). ${
      who === READER
        ? "Run `harness gh-reader token` to see whether the token mints."
        : "Run `gh auth status` to check the login."
    }`
  );
}

const line = (who: string, reading: Reading): string =>
  `${who}: ${RESOURCES.map((name) => `${name} ${reading[name].remaining}/${reading[name].limit} remaining (${reading[name].used} used)`).join(", ")}`;

function spent(who: string, before: Reading, now: Reading): string {
  if (RESOURCES.some((name) => before[name].reset !== now[name].reset)) {
    return `${who}: the window reset between the two readings, so they do not compare. Take a new first reading.`;
  }
  return `${who} spent ${RESOURCES.map((name) => `${now[name].used - before[name].used} ${name}`).join(", ")}`;
}

function refuse(context: CommandContext, message: string, code: number) {
  context.deps.stderr(
    context.json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
  );
  return code;
}

const tokenHelp: CommandHelp = {
  purpose:
    "Mints a read-only kore-reader installation token and prints it on stdout, and nothing else. The gh wrapper on the agent hosts calls it to renew the token it holds in the kernel keyring.",
  when: "When the gh wrapper needs a new reader token, or to see why it cannot mint one.",
  whenNot:
    "To keep a token. It lives one hour, and the wrapper holds it in memory only; never write it to a file.",
  flags: {},
  examples: [
    {
      command: "harness gh-reader token",
      shows: "the token on one line, or the reason it could not be minted",
    },
  ],
  exits: [
    { code: 0, meaning: "the token was printed" },
    {
      code: 1,
      meaning:
        "the token could not be minted; stderr names the identity item or the App installation to fix",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the kore-reader items of the identity store and asks GitHub for one installation token; writes no file and changes nothing on GitHub.",
  },
  seeAlso: ["gh-reader limits"],
};

const limitsHelp: CommandHelp = {
  purpose:
    "Reads the remaining API limit of the current login and of the kore-reader App, for the core and graphql resources, so a lane's polling can be compared before and after the gh wrapper routes it. With --before, it also says what each side spent since an earlier reading.",
  when: "Before and after one lane runs with KORE_GH_READER=on, to see its reads leave the current login's limit and land on the reader's.",
  whenNot:
    "To count calls exactly. Every lane that shares the login moves the current login's number, so the kore-reader line, which only a routed lane moves, is the clean one.",
  flags: {
    before:
      "the JSON an earlier `harness gh-reader limits --json` printed; adds what each side spent since then",
  },
  examples: [
    {
      command: "harness gh-reader limits --json > /dev/null",
      shows: "nothing on screen; pipe it into a variable to keep the reading",
    },
    {
      command: "harness gh-reader limits --before '<the first reading>'",
      shows: "both limits now, and what each side spent since the first",
    },
  ],
  exits: [
    { code: 0, meaning: "both readings were taken" },
    {
      code: 1,
      meaning: "a reading failed; stderr says which side and how to check it",
    },
    { code: 2, meaning: "--before is not the JSON this command printed" },
  ],
  effects: {
    kind: "read-only",
    detail:
      "calls GitHub's rate_limit twice, which counts against no limit; the current login's read runs with KORE_GH_READER=off. Writes no file.",
  },
  seeAlso: ["gh-reader token"],
};

const tokenCommand: Command = {
  summary: "mint a read-only kore-reader token and print it on stdout",
  help: tokenHelp,
  async run(context) {
    const minted = await readerAppToken(context.deps);
    if ("error" in minted) {
      return refuse(context, minted.error, FAILED);
    }
    context.deps.stdout(`${minted.token}\n`);
    return 0;
  },
};

const limitsCommand: Command = {
  summary:
    "read the remaining API limit of the current login and of kore-reader",
  options: { before: "string" },
  help: limitsHelp,
  async run(context) {
    const { deps } = context;
    const earlier =
      typeof context.options["before"] === "string"
        ? readingsOf(context.options["before"])
        : undefined;
    if (typeof context.options["before"] === "string" && !earlier) {
      return refuse(
        context,
        "--before is not a reading. Pass the JSON that `harness gh-reader limits --json` printed.",
        REFUSED,
      );
    }
    const minted = await readerAppToken(deps);
    if ("error" in minted) {
      return refuse(context, minted.error, FAILED);
    }
    const currentLogin = await read(deps, CURRENT_LOGIN, {
      KORE_GH_READER: "off",
    });
    const reader = await read(deps, READER, { GH_TOKEN: minted.token });
    if (typeof currentLogin === "string" || typeof reader === "string") {
      return refuse(
        context,
        [currentLogin, reader].filter((one) => typeof one === "string")[0] ??
          "",
        FAILED,
      );
    }
    if (context.json) {
      deps.stdout(`${JSON.stringify({ currentLogin, reader })}\n`);
      return 0;
    }
    deps.stdout(
      `${[
        line(CURRENT_LOGIN, currentLogin),
        line(READER, reader),
        ...(earlier === undefined
          ? []
          : [
              spent(CURRENT_LOGIN, earlier.currentLogin, currentLogin),
              spent(READER, earlier.reader, reader),
            ]),
      ].join("\n")}\n`,
    );
    return 0;
  },
};

export const ghReaderCommands: Record<string, Command> = {
  token: tokenCommand,
  limits: limitsCommand,
};
