import {
  commandView,
  domainGuides,
  domainView,
  renderJson,
  renderText,
  rootGuide,
  rootView,
  type HelpView,
} from "../help/index.js";
import {
  CommandError,
  type CliDeps,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { domains } from "./domains.js";

const USAGE_ERROR = 2;
const FAILURE = 1;

type Reach =
  | { level: "root" }
  | { level: "domain"; domain: string; commands: Record<string, Command> }
  | { level: "command"; domain: string; name: string; command: Command };

function own<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

function reach(domain: string | undefined, name: string | undefined): Reach {
  const commands = domain === undefined ? undefined : own(domains, domain);
  if (domain === undefined || commands === undefined) {
    return { level: "root" };
  }
  const key = name ?? "";
  const command = own(commands, key);
  if (command === undefined) {
    return { level: "domain", domain, commands };
  }
  return { level: "command", domain, name: key, command };
}

function viewOf(found: Reach): HelpView {
  if (found.level === "root") {
    return rootView(rootGuide, domainGuides);
  }
  if (found.level === "domain") {
    const guide = own(domainGuides, found.domain);
    if (guide === undefined) {
      throw new Error(
        `Domain "${found.domain}" has no guide; add it to help/domain-guides.ts.`,
      );
    }
    return domainView(found.domain, found.commands, guide);
  }
  const path =
    found.name === "" ? found.domain : `${found.domain} ${found.name}`;
  return commandView(path, found.command, found.command.help);
}

function renderLevel(found: Reach, json: boolean): string {
  const view = viewOf(found);
  return json ? renderJson(view) : renderText(view);
}

function unresolved(
  domain: string,
  name: string | undefined,
  found: Exclude<Reach, { level: "command" }>,
): string {
  if (found.level === "root") {
    return `Unknown domain "${domain}".`;
  }
  if (name === undefined) {
    return `Missing command for domain "${domain}".`;
  }
  return `Unknown command "${name}" for domain "${domain}".`;
}

function fail(
  deps: CliDeps,
  json: boolean,
  message: string,
  code: number,
  found: Reach,
): number {
  const prefix = json ? `${JSON.stringify({ error: message })}\n` : "";
  deps.stderr(`${prefix}${message}\n\n${renderLevel(found, false)}`);
  return code;
}

type Parsed =
  | {
      options: Record<string, string | boolean>;
      lists?: Record<string, string[]>;
      operand?: string;
      more?: string[];
    }
  | { error: string };

function keep(
  kind: "string" | "list",
  name: string,
  value: string,
  options: Record<string, string | boolean>,
  lists: Record<string, string[]>,
): void {
  if (kind === "list") {
    lists[name] = [...(lists[name] ?? []), value];
  } else {
    options[name] = value;
  }
}

interface Operands {
  operand?: string;
  more: string[];
}

function addOperand(command: Command, found: Operands, token: string): boolean {
  if (command.operand !== undefined && found.operand === undefined) {
    found.operand = token;
    return true;
  }
  if (
    found.operand !== undefined &&
    found.more.length < (command.moreOperands?.length ?? 0)
  ) {
    found.more.push(token);
    return true;
  }
  return false;
}

function parseOptions(command: Command, tokens: readonly string[]): Parsed {
  const options: Record<string, string | boolean> = {};
  const lists: Record<string, string[]> = {};
  const found: Operands = { more: [] };
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? "";
    if (!token.startsWith("--")) {
      if (!addOperand(command, found, token)) {
        return { error: `Unexpected argument "${token}".` };
      }
      continue;
    }
    const [name = "", inline] = token.slice(2).split(/=(.*)/s, 2);
    const kind = own(command.options ?? {}, name);
    if (kind === undefined) {
      return { error: `Unknown flag "${token}".` };
    }
    if (kind === "boolean") {
      if (inline !== undefined) {
        return { error: `Flag "--${name}" takes no value.` };
      }
      options[name] = true;
      continue;
    }
    const value = inline ?? tokens[++i];
    if (value === undefined) {
      return { error: `Flag "--${name}" needs a value.` };
    }
    keep(kind, name, value, options, lists);
  }
  return {
    options,
    ...(Object.keys(lists).length > 0 ? { lists } : {}),
    ...(found.operand === undefined ? {} : { operand: found.operand }),
    ...(found.more.length > 0 ? { more: found.more } : {}),
  };
}

async function execute(
  command: Command,
  context: CommandContext,
): Promise<number> {
  try {
    return await command.run(context);
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    const { json, deps } = context;
    const prefix = json ? `${JSON.stringify({ error: error.message })}\n` : "";
    deps.stderr(`${prefix}${error.message}\n`);
    return FAILURE;
  }
}

function namesOf(argv: readonly string[]): {
  domain: string | undefined;
  name: string | undefined;
} {
  const words = argv.filter((token) => !token.startsWith("-"));
  return { domain: words[0], name: words[1] };
}

function passesThrough(argv: readonly string[]): boolean {
  const separator = argv.indexOf("--");
  if (separator < 0) {
    return false;
  }
  const { domain, name } = namesOf(argv.slice(0, separator));
  const found = reach(domain, name);
  return found.level === "command" && found.command.passthrough === true;
}

export function run(argv: readonly string[], deps: CliDeps): Promise<number> {
  if (!passesThrough(argv)) {
    return runArgv(argv, deps);
  }
  const separator = argv.indexOf("--");
  return runArgv(argv.slice(0, separator), deps, argv.slice(separator + 1));
}

async function runArgv(
  argv: readonly string[],
  deps: CliDeps,
  passthrough?: readonly string[],
): Promise<number> {
  const json = argv.includes("--json");
  const help = argv.includes("--help") || argv.includes("-h");
  const words: number[] = [];
  argv.forEach((token, i) => {
    if (!token.startsWith("-") && words.length < 2) {
      words.push(i);
    }
  });
  const domain = argv[words[0] ?? -1];
  const name = argv[words[1] ?? -1];
  if (help || domain === undefined) {
    deps.stdout(renderLevel(reach(domain, name), json));
    return 0;
  }
  const rest = argv.filter(
    (token, i) =>
      !words.includes(i) &&
      token !== "--json" &&
      token !== "--help" &&
      token !== "-h",
  );
  const failure = domain === "hook" ? FAILURE : USAGE_ERROR;
  const found = reach(domain, name);
  const early = argv
    .slice(0, words[1] ?? 0)
    .find((t) => t.startsWith("-") && !["--json", "--help", "-h"].includes(t));
  if (early !== undefined) {
    return fail(
      deps,
      json,
      `Put "${early}" after the command: harness <domain> <command> [flags].`,
      failure,
      found,
    );
  }
  if (found.level !== "command") {
    return fail(deps, json, unresolved(domain, name, found), failure, found);
  }
  const parsed = parseOptions(found.command, rest);
  if ("error" in parsed) {
    return fail(deps, json, parsed.error, failure, found);
  }
  return await execute(found.command, {
    json,
    options: parsed.options,
    ...("lists" in parsed ? { lists: parsed.lists } : {}),
    operand: parsed.operand,
    ...("more" in parsed ? { more: parsed.more } : {}),
    ...(passthrough === undefined ? {} : { passthrough }),
    deps,
  });
}
