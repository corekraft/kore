import { createHash } from "node:crypto";
import { formatSender, readSender, type Sender } from "../sender/index.js";

/**
 * The hidden markers and the verdict of a decision brief (ADR 0191). A brief and its verdicts
 * are GitHub comments or issue bodies, each starting with a sender line; the markers below sit
 * under it. Parsing is strict: anything missing, malformed, or without a sender line reads as
 * no marker, so a brief or verdict the harness cannot trust is never treated as one.
 */

/** The four two-way-door tests of ADR 0191: each is a part a challenger ticks or does not. */
export interface DoorTests {
  /** Behind a flag that is off, or changes no behaviour. */
  readonly flagOrNoChange: boolean;
  /** `git revert` undoes it completely. */
  readonly revertable: boolean;
  /** Has no external effect: nothing bought, published, emailed or issued as a credential. */
  readonly noExternalEffect: boolean;
  /** Destroys nothing and supersedes no accepted ADR. */
  readonly destroysNothing: boolean;
}

const TEST_KEYS = [
  "flagOrNoChange",
  "revertable",
  "noExternalEffect",
  "destroysNothing",
] as const satisfies readonly (keyof DoorTests)[];

/** The session that wrote a brief or a verdict, and the model it ran on. */
export interface Writer {
  readonly role: string;
  readonly session: string;
  readonly model: string;
}

interface VerdictFields {
  /** The brief issue's number. */
  readonly brief: number;
  /** The strongest counter-argument; a verdict without one is refused. */
  readonly counterArgument: string;
  readonly escalates: boolean;
  /** Whether the challenger was outside the product (the context map and the brief only). */
  readonly outsideProduct: boolean;
  /** SHA-256 of the brief body when the verdict was given, so a default can see it is unchanged. */
  readonly digest: string;
}

/** A two-way verdict: every test passes. A one-way verdict carries no tests. */
export type Verdict =
  | (VerdictFields & { readonly door: "two-way"; readonly tests: DoorTests })
  | (VerdictFields & { readonly door: "one-way" });

const WRITER_LINE =
  /^<!-- decision-writer role=([a-z][a-z0-9-]*) session=([a-z0-9_-]+) model=([a-z0-9][a-z0-9._-]{0,99}) -->$/gm;
const VERDICT_LINE = /^<!-- decision-verdict (\{.*\}) -->$/gm;
const DIGEST = /^[0-9a-f]{64}$/;

/** The body with CRLF line endings read as LF, so a brief re-saved by GitHub reads the same. */
function normalised(body: string): string {
  return body.replace(/\r\n/g, "\n");
}

/** The marker line naming who wrote a brief or verdict. */
export function renderWriterMarker(writer: Writer): string {
  return `<!-- decision-writer role=${writer.role} session=${writer.session} model=${writer.model} -->`;
}

/**
 * The writer a body's marker names, when the body has a sender line, exactly one marker, and
 * the marker names the same session as the sender line. The sender line is written from the
 * spawn environment, so the marker cannot name a session the sender line did not.
 */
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

/** A brief body: the sender line, the writer marker, then the brief's text. */
export function renderBrief(
  sender: Sender,
  writer: Writer,
  text: string,
): string {
  return `${formatSender(sender)}\n${renderWriterMarker(writer)}\n${text}`;
}

/** The SHA-256 hex digest of a brief body, read with LF line endings and no surrounding space. */
export function briefDigest(body: string): string {
  return createHash("sha256").update(normalised(body).trim()).digest("hex");
}

/**
 * The brief's text in a filed body: the body without the sender line and the writer marker that renderBrief puts above
 * it, read with LF line endings and no surrounding space. A rerun compares this text, so the same brief filed by another
 * session, on another model, is the same brief (#2777).
 */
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

/** The hidden verdict payload as one line. `<` and `>` are escaped, so no "-->" can end the comment early. */
function payloadLine(verdict: Verdict): string {
  const json = JSON.stringify(verdict).replace(/[<>]/g, (char) =>
    char === "<" ? "\\u003c" : "\\u003e",
  );
  return `<!-- decision-verdict ${json} -->`;
}

/** The text a person reads on the issue; a reader never parses it, the hidden payload is the record. */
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

/** A verdict body: the sender line, the challenger's writer marker, the verdict payload, then its text. */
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

/** The tests a payload carries, each a boolean; undefined when any is missing or not one. */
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

/**
 * The verdict a payload describes, checked field by field. A two-way verdict is refused unless
 * every test passes (ADR 0191: an unticked test makes the decision one-way), and a one-way
 * verdict is refused if it carries tests.
 */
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

/** The writer and verdict a body carries, or undefined when either marker is missing or malformed. */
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
