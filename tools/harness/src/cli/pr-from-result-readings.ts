import {
  CREDENTIAL_MARKS,
  CREDENTIAL_PATTERNS,
  SECRET_PATTERNS,
} from "./pr-from-result-rule-lists.js";

const BLANKS_AND_BREAKS = /[ \t\r\n\\]+/g;
const PERCENT_CODE = /%([0-9A-Fa-f]{2})/g;
const BASE64_RUN = /[A-Za-z0-9+/]{16,}/g;
const BASE64URL_RUN = /[A-Za-z0-9_-]{16,}/g;
const HEX_RUN = /[0-9A-Fa-f]{16,}/g;
const BASE64_GROUP = 4;
const HEX_PAIR = 2;

export function secretFoundIn(content: Buffer): boolean {
  return readingsOf(content).some(plainlyIn);
}

export function readingsOf(content: Buffer): Buffer[] {
  const text = content.toString("latin1");
  const variants = [...new Set([text, joinedLines(text)])];
  return variants.flatMap((variant) => [
    latin1Bytes(variant),
    ...decodedOnce(variant),
  ]);
}

function joinedLines(text: string): string {
  return text.replace(BLANKS_AND_BREAKS, (run) =>
    run.includes("\n") ? "" : run,
  );
}

function decodedOnce(text: string): Buffer[] {
  return [
    ...percentDecoded(text),
    ...fromEachStart(runsOf(text, BASE64_RUN), BASE64_GROUP, (run) =>
      Buffer.from(dropPadding(run), "base64"),
    ),
    ...fromEachStart(
      runsOf(text, BASE64URL_RUN).filter(
        (run) => run.includes("-") || run.includes("_"),
      ),
      BASE64_GROUP,
      (run) => Buffer.from(dropPadding(run), "base64url"),
    ),
    ...fromEachStart(runsOf(text, HEX_RUN), HEX_PAIR, hexOf),
  ];
}

function percentDecoded(text: string): Buffer[] {
  if (!text.includes("%")) {
    return [];
  }
  const decoded = text.replace(PERCENT_CODE, (_all, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return [latin1Bytes(decoded)];
}

function runsOf(text: string, form: RegExp): string[] {
  return [...text.matchAll(form)].map((match) => match[0]);
}

function fromEachStart(
  runs: string[],
  group: number,
  decode: (run: string) => Buffer,
): Buffer[] {
  return runs.flatMap((run) =>
    Array.from({ length: group }, (_unused, offset) =>
      decode(run.slice(offset)),
    ),
  );
}

function dropPadding(run: string): string {
  return run.length % BASE64_GROUP === 1 ? run.slice(0, -1) : run;
}

function hexOf(run: string): Buffer {
  return Buffer.from(run.slice(0, run.length - (run.length % HEX_PAIR)), "hex");
}

function latin1Bytes(text: string): Buffer {
  return Buffer.from(text, "latin1");
}

function plainlyIn(content: Buffer): boolean {
  const text = content.toString("latin1");
  return credentialIn(text) || SECRET_PATTERNS.some((form) => form.test(text));
}

function credentialIn(text: string): boolean {
  return (
    CREDENTIAL_MARKS.some((mark) => text.includes(mark)) &&
    CREDENTIAL_PATTERNS.some((form) => form.test(text))
  );
}
