import { createHash } from "node:crypto";
import { formatSender, readSender, type Sender } from "../sender/index.js";

export interface DoorTests {
  readonly flagOrNoChange: boolean;
  readonly revertable: boolean;
  readonly noExternalEffect: boolean;
  readonly destroysNothing: boolean;
}

const TEST_KEYS = [
  "flagOrNoChange",
  "revertable",
  "noExternalEffect",
  "destroysNothing",
] as const satisfies readonly (keyof DoorTests)[];

export interface Writer {
  readonly role: string;
  readonly session: string;
  readonly model: string;
}

interface VerdictFields {
  readonly brief: number;
  readonly counterArgument: string;
  readonly escalates: boolean;
  readonly outsideProduct: boolean;
  readonly digest: string;
}

export type Verdict =
  | (VerdictFields & { readonly door: "two-way"; readonly tests: DoorTests })
  | (VerdictFields & { readonly door: "one-way" });

const WRITER_LINE =
  /^<!-- decision-writer role=([a-z][a-z0-9-]*) session=([a-z0-9_-]+) model=([a-z0-9][a-z0-9._-]{0,99}) -->$/gm;
const VERDICT_LINE = /^<!-- decision-verdict (\{.*\}) -->$/gm;
const DIGEST = /^[0-9a-f]{64}$/;

function normalised(body: string): string {
  return body.replace(/\r\n/g, "\n");
}

export function renderWriterMarker(writer: Writer): string {
  return `<!-- decision-writer role=${writer.role} session=${writer.session} model=${writer.model} -->`;
}

export function parseWriterMarker(body: string): Writer | undefined {
  const text = normalised(body);
  const sender = readSender(text);
  if (sender?.session === undefined) {
    return undefined;
  }
  const found = [...text.matchAll(WRITER_LINE)];
  if (found.length !== 1) {
    return undefined;
  }
  const [, role, session, model] = found[0] ?? [];
  if (
    role === undefined ||
    session === undefined ||
    model === undefined ||
    role !== sender.session.role ||
    session !== sender.session.name
  ) {
    return undefined;
  }
  return { role, session, model };
}

export function renderBrief(
  sender: Sender,
  writer: Writer,
  text: string,
): string {
  return `${formatSender(sender)}\n${renderWriterMarker(writer)}\n${text}`;
}

export function briefDigest(body: string): string {
  return createHash("sha256").update(normalised(body).trim()).digest("hex");
}

export function briefTextOf(body: string): string {
  const text = normalised(body);
  const lines = text.split("\n");
  if (readSender(text) !== undefined) {
    lines.shift();
  }
  if (lines[0]?.startsWith("<!-- decision-writer ")) {
    lines.shift();
  }
  return lines.join("\n").trim();
}

function payloadLine(verdict: Verdict): string {
  const json = JSON.stringify(verdict).replace(/[<>]/g, (char) =>
    char === "<" ? "\\u003c" : "\\u003e",
  );
  return `<!-- decision-verdict ${json} -->`;
}

function visibleText(verdict: Verdict): string {
  const door =
    verdict.door === "two-way" ? "two-way (all four tests pass)" : "one-way";
  const yes = (flag: boolean) => (flag ? "yes" : "no");
  const quoted = verdict.counterArgument
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return [
    `Verdict on brief #${verdict.brief}: ${door}.`,
    `Escalates: ${yes(verdict.escalates)}. Challenger outside the product: ${yes(verdict.outsideProduct)}.`,
    `Strongest counter-argument:\n\n${quoted}`,
    `Brief digest: ${verdict.digest}`,
  ].join("\n\n");
}

export function renderVerdict(
  sender: Sender,
  writer: Writer,
  verdict: Verdict,
): string {
  return [
    formatSender(sender),
    renderWriterMarker(writer),
    payloadLine(verdict),
    visibleText(verdict),
  ].join("\n");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTests(value: unknown): DoorTests | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  if (!TEST_KEYS.every((key) => typeof value[key] === "boolean")) {
    return undefined;
  }
  return {
    flagOrNoChange: value["flagOrNoChange"] === true,
    revertable: value["revertable"] === true,
    noExternalEffect: value["noExternalEffect"] === true,
    destroysNothing: value["destroysNothing"] === true,
  };
}

function readVerdict(json: string): Verdict | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!isRecord(raw)) {
    return undefined;
  }
  const { brief, door, counterArgument, escalates, outsideProduct, digest } =
    raw;
  if (
    typeof brief !== "number" ||
    !Number.isSafeInteger(brief) ||
    brief < 1 ||
    typeof counterArgument !== "string" ||
    counterArgument.trim() === "" ||
    typeof escalates !== "boolean" ||
    typeof outsideProduct !== "boolean" ||
    typeof digest !== "string" ||
    !DIGEST.test(digest)
  ) {
    return undefined;
  }
  const fields = {
    brief,
    counterArgument,
    escalates,
    outsideProduct,
    digest,
  };
  if (door === "one-way") {
    return raw["tests"] === undefined ? { ...fields, door } : undefined;
  }
  if (door !== "two-way") {
    return undefined;
  }
  const tests = readTests(raw["tests"]);
  if (tests === undefined || !TEST_KEYS.every((key) => tests[key])) {
    return undefined;
  }
  return { ...fields, door, tests };
}

export function parseVerdict(
  body: string,
): { readonly writer: Writer; readonly verdict: Verdict } | undefined {
  const text = normalised(body);
  const writer = parseWriterMarker(text);
  if (writer === undefined) {
    return undefined;
  }
  const found = [...text.matchAll(VERDICT_LINE)];
  if (found.length !== 1) {
    return undefined;
  }
  const verdict = readVerdict(found[0]?.[1] ?? "");
  return verdict === undefined ? undefined : { writer, verdict };
}
