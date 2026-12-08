export const SERVE_FLAG = "--serve-hooks";
export const CLIENT_WAIT_MS = 2000;

export interface HookRequest {
  argv: string[];
  cwd: string;
  env: Record<string, string>;
  stdin: string;
  clientMs?: number;
}

export interface HookOutput {
  code: number;
  stdout: string;
  stderr: string;
}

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

export function parseRequest(text: string): HookRequest | undefined {
  const value = parseJson(text);
  return isRequest(value) ? value : undefined;
}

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

export const encodeReply = (reply: HookReply): string => JSON.stringify(reply);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
