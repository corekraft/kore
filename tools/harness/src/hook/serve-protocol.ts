// The hook server's wire format (#2354): the client sends one JSON request and ends it; the server
// answers with one JSON reply and ends. A reply the client cannot read counts as unavailable, so the
// client runs the bundle instead. Pure: no I/O.

/** The flag that starts the resident server: `node <bundle> --serve-hooks <socket>`. */
export const SERVE_FLAG = "--serve-hooks";

/**
 * One hook call as the client forwards it: the harness arguments, the caller's directory, environment and
 * stdin, and the CPU milliseconds the client itself has used so far, so the server charges the whole call (#2354).
 */
export interface HookRequest {
  argv: string[];
  cwd: string;
  env: Record<string, string>;
  stdin: string;
  clientMs?: number;
}

/** What a run printed and the code it signals with. */
export interface HookOutput {
  code: number;
  stdout: string;
  stderr: string;
}

/** The server's answer: the run's output, or a decline that sends the client to the bundle. */
export type HookReply = ({ kind: "output" } & HookOutput) | { kind: "decline" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === "string";

const isTextMap = (value: unknown): value is Record<string, string> =>
  isRecord(value) && Object.values(value).every(isText);

const isCpu = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === "number" && Number.isFinite(value) && value >= 0);

const isRequest = (value: unknown): value is HookRequest =>
  isRecord(value) &&
  Array.isArray(value["argv"]) &&
  value["argv"].every(isText) &&
  isText(value["cwd"]) &&
  isTextMap(value["env"]) &&
  isText(value["stdin"]) &&
  isCpu(value["clientMs"]);

const isOutput = (value: Record<string, unknown>): boolean =>
  Number.isSafeInteger(value["code"]) &&
  isText(value["stdout"]) &&
  isText(value["stderr"]);

/** Reads a request off the wire; undefined for anything that is not one, so the server declines it. */
export function parseRequest(text: string): HookRequest | undefined {
  const value = parseJson(text);
  return isRequest(value) ? value : undefined;
}

/** Reads a reply off the wire; undefined for anything that is not one, which the client treats as unavailable. */
export function parseReply(text: string): HookReply | undefined {
  const value = parseJson(text);
  if (!isRecord(value)) {
    return undefined;
  }
  if (value["kind"] === "decline") {
    return { kind: "decline" };
  }
  if (value["kind"] === "output" && isOutput(value)) {
    return {
      kind: "output",
      code: value["code"] as number,
      stdout: value["stdout"] as string,
      stderr: value["stderr"] as string,
    };
  }
  return undefined;
}

/** Writes a reply for the wire. */
export const encodeReply = (reply: HookReply): string => JSON.stringify(reply);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
