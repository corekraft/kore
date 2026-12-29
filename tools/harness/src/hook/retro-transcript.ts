import { readSender } from "../sender/index.js";
import { FOLLOW_UP_PREFIX } from "../session/index.js";

const MAX_ERROR = 120;
const MIN_CORRECTION_WORDS = 4;

export interface Block {
  type?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  is_error?: boolean;
  content?: unknown;
  text?: string;
}

export interface TranscriptEvent {
  line: number;
  type?: string;
  agentSetting?: string;
  timestamp?: string;
  cwd?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  isCompactSummary?: boolean;
  origin?: { kind?: string };
  message?: { content?: unknown };
  attachment?: { type?: string; content?: unknown; toolUseID?: string };
}

export interface Transcript {
  id: string;
  events: TranscriptEvent[];
  skipped: number;
  unavailable?: true;
}

export function parseLine(
  raw: string,
  line: number,
): TranscriptEvent | "skipped" | null {
  if (raw.trim() === "") {
    return null;
  }
  try {
    const value = JSON.parse(raw) as unknown;
    if (value === null || typeof value !== "object") {
      throw new Error("not an object");
    }
    return { ...value, line };
  } catch {
    return "skipped";
  }
}

function take(session: Transcript, raw: string, line: number): void {
  const parsed = parseLine(raw, line);
  if (parsed === "skipped") {
    session.skipped++;
  } else if (parsed !== null) {
    session.events.push(parsed);
  }
}

export function parseTranscript(id: string, text: string): Transcript {
  const session: Transcript = { id, events: [], skipped: 0 };
  text.split("\n").forEach((raw, index) => take(session, raw, index + 1));
  return session;
}

export async function readTranscript(
  id: string,
  lines: AsyncIterable<string>,
): Promise<Transcript> {
  const session: Transcript = { id, events: [], skipped: 0 };
  let line = 0;
  for await (const raw of lines) {
    line++;
    take(session, raw, line);
  }
  return session;
}

const ERROR_WORDS =
  /\b(errors?|fail(ed|ure|ures)?|fatal|not found|no such|denied|cannot|invalid|refused|no matches)\b/i;
const SHELL_PREFIX = /^(\(eval\):\d+:|zsh:|bash:|sh:)/;
const NOT_OUTPUT_ERROR = /^(- |#|import |export |\|)/;

const looksLikeError = (line: string): boolean =>
  !NOT_OUTPUT_ERROR.test(line) &&
  (ERROR_WORDS.test(line) || SHELL_PREFIX.test(line));

export function summarizeError(text: string): string {
  const lines = text
    .replace(/<\/?tool_use_error>/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  let head = lines[0] ?? "";
  let prefix = "";
  if (/^Exit code \d+$/.test(head)) {
    prefix = head;
    head = lines.slice(1).find(looksLikeError) ?? "";
  }
  const normalized = head
    .replace(/'[^']*'|"[^"]*"/g, "<q>")
    .replace(/(^|[\s(=])\/[^\s)]*/g, "$1<path>")
    .replace(/(^|\s)\S*\*\S*/g, "$1<glob>")
    .replace(/\b\d+\b/g, "N");
  const joined =
    prefix && normalized ? `${prefix}: ${normalized}` : prefix || normalized;
  return joined.slice(0, MAX_ERROR);
}

export const blocksOf = (event: TranscriptEvent): Block[] =>
  Array.isArray(event.message?.content)
    ? (event.message.content as Block[])
    : [];

export function resultText(block: Block): string {
  const { content } = block;
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return (content as ({ text?: string } | null)[])
      .map((part) => part?.text ?? "")
      .join("\n");
  }
  return "";
}

export const callSignature = (input: Record<string, unknown> = {}): string =>
  JSON.stringify(
    input["command"] ?? input["new_string"] ?? input["content"] ?? input,
  );

const INJECTED = /^\s*<(command-|local-command|task-notification)/;

function typedText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  return (content as Block[])
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

export const isAgentSetting = (event: TranscriptEvent): boolean =>
  event.type === "agent-setting" && Boolean(event.agentSetting);

export function humanText(event: TranscriptEvent): string | null {
  const notTyped =
    event.type !== "user" ||
    event.isSidechain ||
    event.isMeta ||
    event.isCompactSummary;
  if (notTyped || (event.origin && event.origin.kind !== "human")) {
    return null;
  }
  const text = typedText(event.message?.content);
  return text.trim() === "" || INJECTED.test(text) ? null : text;
}

const CORRECTION_WORD =
  /\b(no|not|dont|don't|don’t|stop|instead|wrong|again|actually|should|never)\b/i;

const LEGACY_TAG = /^\s*(\(orchestrator\)|orchestrator:|\[herdr:)/i;
const SESSION_NAME_LINE =
  /^\s*You are ([^;\n]+); your session name is \1\.\s*$/m;

export const isOrchestratorBrief = (text: string): boolean =>
  readSender(text.trimStart()) !== undefined ||
  text.trimStart().toLowerCase().startsWith(FOLLOW_UP_PREFIX) ||
  LEGACY_TAG.test(text) ||
  SESSION_NAME_LINE.test(text);

export function briefSessionName(text: string): string | undefined {
  return SESSION_NAME_LINE.exec(text)?.[1];
}

export const readsAsCorrection = (text: string): boolean =>
  CORRECTION_WORD.test(text);

export const ownWords = (text: string): string =>
  text
    .replace(/<pasted_content[^>]*>[\s\S]*?<\/pasted_content[^>]*>/g, " ")
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, " ");

export const phrasesOf = (text: string): string[] =>
  text
    .split(/[.!?;\n]+/)
    .map((part) =>
      part
        .toLowerCase()
        .replace(/['’`]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim(),
    )
    .filter((phrase) => phrase.split(" ").length >= MIN_CORRECTION_WORDS);

export interface Span {
  first: string | null;
  last: string | null;
}

export function extendSpan(span: Span, event: TranscriptEvent): Span {
  const stamp = event.timestamp;
  if (stamp) {
    if (span.first === null || stamp < span.first) {
      span.first = stamp;
    }
    if (span.last === null || stamp > span.last) {
      span.last = stamp;
    }
  }
  return span;
}
