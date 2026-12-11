import { bareSends, type BareSend } from "./retro-bare.js";
import { mainCommand, type MainCommand } from "./retro-main.js";
import {
  blocksOf,
  briefSessionName,
  callSignature,
  humanText,
  isAgentSetting,
  isOrchestratorBrief,
  ownWords,
  phrasesOf,
  readsAsCorrection,
  resultText,
  summarizeError,
  type Block,
  type Transcript,
  type TranscriptEvent,
} from "./retro-transcript.js";

const GUARD_TAG = /\[guard:([a-z0-9-]+)\]/g;
const SLASH_COMMAND = /<command-name>\/?([a-z0-9:-]+)<\/command-name>/;

const typedContent = (content: unknown): string => {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  return (content as Block[])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
};

type Ordered =
  | { kind: "call"; id: string; name: string; signature: string }
  | { kind: "human" };

export interface Warning {
  rule: string;
  toolUseId: string | undefined;
  line: number;
  excerpt: string;
  glob: string;
}

const MAX_EXCERPT = 120;

export interface MainFigures {
  pollMs: number;
  reads: number;
  signed: number;
  raw: number;
}

interface MainCall {
  id: string;
  at: string | undefined;
  ended: string | undefined;
  background: boolean;
  sidechain: boolean;
  figures: MainCommand;
}

const NO_MAIN: MainFigures = { pollMs: 0, reads: 0, signed: 0, raw: 0 };

function elapsedMs({ at, ended }: MainCall): number {
  if (at === undefined || ended === undefined) {
    return 0;
  }
  const ms = Date.parse(ended) - Date.parse(at);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

function figuresOf(calls: MainCall[]): MainFigures {
  const own = calls.filter((call) => !call.sidechain);
  const checks = new Map<string, number>();
  for (const { figures } of own) {
    for (const pr of figures.prChecks) {
      checks.set(pr, (checks.get(pr) ?? 0) + 1);
    }
  }
  const isPoll = ({ figures }: MainCall) =>
    figures.loop || figures.prChecks.some((pr) => (checks.get(pr) ?? 0) >= 2);
  const total = (pick: (figures: MainCommand) => number) =>
    own.reduce((sum, call) => sum + pick(call.figures), 0);
  return {
    pollMs: own
      .filter((call) => !call.background && isPoll(call))
      .reduce((sum, call) => sum + elapsedMs(call), 0),
    reads: total((figures) => figures.reads),
    signed: total((figures) => figures.signed),
    raw: total((figures) => figures.raw),
  };
}

const excerptOf = (
  name: string,
  input: Record<string, unknown> = {},
): string => {
  const command = input["command"];
  if (typeof command !== "string") {
    return name;
  }
  return (command.split("\n")[0] ?? "").trim().slice(0, MAX_EXCERPT);
};

export interface GuardCounts {
  blocks: number;
  warnings: number;
}

export type Outcome = "heeded" | "repeated" | "overridden" | "unresolved";

export interface GuardBlock {
  rule: string;
  line: number;
  excerpt: string;
}

const GLOB_NAMED = /\[guard:([a-z0-9-]+)\] (\S+) is an unquoted glob;/g;

const LEADING_TAG =
  /^\s*(?:PreToolUse:\S+ hook (?:blocking )?error: [^\n]*?\]: )?\[guard:([a-z0-9-]+)\]/;

const tagsIn = (text: string): string[] =>
  [...text.matchAll(GUARD_TAG)].map((match) => match[1] ?? "");

export interface AnalysisOptions {
  launchPromptExclusion?: boolean;
}

export class SessionAnalysis {
  readonly guards: Record<string, GuardCounts> = {};
  readonly failures: { tool: string; error: string }[] = [];
  readonly skills = new Set<string>();
  readonly slashCommands: string[] = [];
  readonly subagents: string[] = [];
  readonly phrases: { phrase: string; line: number }[] = [];
  readonly warnings: Warning[] = [];
  readonly guardBlocks: GuardBlock[] = [];
  readonly ordered: Ordered[] = [];
  readonly bare: Record<BareSend, number> = { gh: 0, herdr: 0 };
  readonly main: MainFigures;
  sessionName: string | undefined = undefined;
  private namedAlready = false;
  private readonly mainCalls = new Map<string, MainCall>();
  private readonly calls = new Map<string, string>();
  private readonly excerpts = new Map<string, string>();
  private failedSinceHuman = false;
  private launchOpen = false;
  private readonly launchPromptExclusion: boolean;

  constructor(session: Transcript, options: AnalysisOptions = {}) {
    this.launchPromptExclusion = options.launchPromptExclusion === true;
    for (const event of session.events) {
      for (const block of blocksOf(event)) {
        this.block(event, block);
      }
      this.attachment(event);
      this.launchOpen ||= isAgentSetting(event);
      this.human(event);
      this.slash(event);
    }
    this.main =
      this.sessionName === undefined
        ? figuresOf([...this.mainCalls.values()])
        : { ...NO_MAIN };
  }

  private bump(rule: string, key: keyof GuardCounts): void {
    const counts = (this.guards[rule] ??= { blocks: 0, warnings: 0 });
    counts[key]++;
  }

  private block(event: TranscriptEvent, block: Block): void {
    if (event.type === "assistant" && block.type === "tool_use") {
      this.toolUse(event, block);
    } else if (event.type === "user" && block.type === "tool_result") {
      this.toolResult(event, block);
      if (block.is_error) {
        this.toolFailure(event, block);
      }
    }
  }

  private toolResult(event: TranscriptEvent, block: Block): void {
    const call = this.mainCalls.get(block.tool_use_id ?? "");
    if (call !== undefined) {
      call.ended = event.timestamp;
    }
  }

  private toolUse(event: TranscriptEvent, block: Block): void {
    const id = block.id ?? "";
    const name = block.name ?? "";
    this.calls.set(id, name);
    this.excerpts.set(id, excerptOf(name, block.input));
    this.ordered.push({
      kind: "call",
      id,
      name,
      signature: callSignature(block.input),
    });
    const command = block.input?.["command"];
    if (name === "Bash" && typeof command === "string") {
      for (const send of bareSends(command)) {
        this.bare[send]++;
      }
      this.mainCalls.set(id, {
        id,
        at: event.timestamp,
        ended: undefined,
        background: block.input?.["run_in_background"] === true,
        sidechain: event.isSidechain === true,
        figures: mainCommand(command),
      });
    }
    const skill = block.input?.["skill"];
    if (name === "Skill" && typeof skill === "string" && skill) {
      this.skills.add(skill);
    }
    const agent = block.input?.["subagent_type"];
    if (name === "Agent" && typeof agent === "string" && agent) {
      this.subagents.push(agent);
    }
  }

  private toolFailure(event: TranscriptEvent, block: Block): void {
    this.failedSinceHuman = true;
    const text = resultText(block);
    const leading = LEADING_TAG.exec(text)?.[1];
    const tags = new Set(leading ? [leading] : []);
    if (tags.size === 0) {
      this.failures.push({
        tool: this.calls.get(block.tool_use_id ?? "") ?? "unknown",
        error: summarizeError(text),
      });
    }
    for (const tag of tags) {
      this.bump(tag, "blocks");
      this.guardBlocks.push({
        rule: tag,
        line: event.line,
        excerpt: summarizeError(text),
      });
    }
  }

  private attachment(event: TranscriptEvent): void {
    const { attachment } = event;
    if (
      event.type !== "attachment" ||
      attachment?.type !== "hook_additional_context"
    ) {
      return;
    }
    const toolUseId = attachment.toolUseID;
    const text = [attachment.content].flat().join("\n");
    const globs = new Map(
      [...text.matchAll(GLOB_NAMED)].map((match) => [
        match[1] ?? "",
        match[2] ?? "",
      ]),
    );
    for (const rule of tagsIn(text)) {
      this.bump(rule, "warnings");
      this.warnings.push({
        rule,
        toolUseId,
        line: event.line,
        excerpt: this.excerpts.get(toolUseId ?? "") ?? "",
        glob: globs.get(rule) ?? "",
      });
    }
  }

  private human(event: TranscriptEvent): void {
    const text = humanText(event);
    if (text === null) {
      return;
    }
    this.ordered.push({ kind: "human" });
    if (!this.namedAlready) {
      this.namedAlready = true;
      this.sessionName = briefSessionName(text);
    }
    const own = ownWords(text);
    const launch = this.launchPromptExclusion && this.launchOpen;
    this.launchOpen = false;
    const brief = launch || isOrchestratorBrief(text);
    if (!brief && (this.failedSinceHuman || readsAsCorrection(own))) {
      for (const phrase of phrasesOf(own)) {
        this.phrases.push({ phrase, line: event.line });
      }
    }
    this.failedSinceHuman = false;
  }

  private slash(event: TranscriptEvent): void {
    if (event.type !== "user") {
      return;
    }
    const match = SLASH_COMMAND.exec(typedContent(event.message?.content));
    if (match) {
      this.slashCommands.push(match[1] ?? "");
    }
  }

  outcome(warning: Warning): Outcome {
    const call = this.ordered.findIndex(
      (item) => item.kind === "call" && item.id === warning.toolUseId,
    );
    const warned = this.ordered[call];
    if (warned?.kind !== "call") {
      return "unresolved";
    }
    for (const item of this.ordered.slice(call + 1)) {
      if (item.kind === "human") {
        return "overridden";
      }
      if (item.name === warned.name) {
        return item.signature === warned.signature ? "repeated" : "heeded";
      }
    }
    return "unresolved";
  }
}
