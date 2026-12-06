import type {
  Command,
  CommandEffects,
  CommandExample,
  CommandExit,
  CommandHelp,
} from "../runtime/index.js";
import type { DomainGuide, RootFlow, RootGuide } from "./guide.js";

export interface RootView {
  level: "root";
  what: string;
  domains: { name: string; purpose: string }[];
  flows: RootFlow[];
  deeper: string;
}

export interface DomainView {
  level: "domain";
  domain: string;
  purpose: string;
  flow: string;
  commands: { path: string; summary: string }[];
  seeAlso: string[];
}

export interface FlagView {
  name: string;
  kind: "string" | "boolean" | "list";
  description: string;
}

export interface CommandView {
  level: "command";
  path: string;
  summary: string;
  purpose: string;
  when: string;
  whenNot: string;
  usage: string;
  flags: FlagView[];
  operand?: { name: string; description: string };
  examples: CommandExample[];
  exits: CommandExit[];
  effects: CommandEffects;
  seeAlso: string[];
}

export type HelpView = RootView | DomainView | CommandView;

function pathOf(domain: string, name: string): string {
  return name === "" ? domain : `${domain} ${name}`;
}

function usageOf(path: string, command: Command): string {
  const more = Array.from(
    { length: command.moreOperands ?? 0 },
    (_, i) => ` <operand ${i + 2}>`,
  ).join("");
  const operand =
    command.operand === undefined ? "" : ` <${command.operand}>${more}`;
  const flags = Object.entries(command.options ?? {})
    .map(([name, kind]) =>
      kind === "boolean" ? ` [--${name}]` : ` [--${name} <value>]`,
    )
    .join("");
  return `harness ${path}${operand}${flags}`;
}

export function rootView(
  guide: RootGuide,
  guides: Record<string, DomainGuide>,
): RootView {
  return {
    level: "root",
    what: guide.what,
    domains: Object.entries(guides).map(([name, domain]) => ({
      name,
      purpose: domain.purpose,
    })),
    flows: guide.flows,
    deeper: guide.deeper,
  };
}

export function domainView(
  domain: string,
  commands: Record<string, Command>,
  guide: DomainGuide,
): DomainView {
  return {
    level: "domain",
    domain,
    purpose: guide.purpose,
    flow: guide.flow,
    commands: Object.entries(commands).map(([name, command]) => ({
      path: pathOf(domain, name),
      summary: command.summary,
    })),
    seeAlso: guide.seeAlso ?? [],
  };
}

export function commandView(
  path: string,
  command: Command,
  help: CommandHelp,
): CommandView {
  return {
    level: "command",
    path,
    summary: command.summary,
    purpose: help.purpose,
    when: help.when,
    whenNot: help.whenNot,
    usage: usageOf(path, command),
    flags: Object.entries(command.options ?? {}).map(([name, kind]) => ({
      name,
      kind,
      description: help.flags[name] ?? "",
    })),
    ...(command.operand === undefined
      ? {}
      : {
          operand: {
            name: command.operand,
            description: help.operand ?? "",
          },
        }),
    examples: help.examples,
    exits: help.exits,
    effects: help.effects,
    seeAlso: help.seeAlso,
  };
}
