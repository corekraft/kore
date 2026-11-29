// The resident hook server's answer to one request (#2354). It runs the request through the serving
// callbacks, declines a request it cannot read, and closes once the bundle it runs from has been rebuilt,
// so a rebuild never leaves an old guard in use (ADR 0092). Pure apart from the callbacks it is given.
import {
  encodeReply,
  parseRequest,
  type HookOutput,
  type HookRequest,
} from "./serve-protocol.js";

/** What the server needs from its process: the bundle's fingerprint now, and a run of one request. */
export interface Serving {
  /** The bundle's fingerprint now; a fingerprint that differs from the server's start means a rebuild. */
  fingerprint(): string;
  /** Runs the request as a cold bundle run would, and returns what it printed. */
  execute(request: HookRequest): Promise<HookOutput>;
}

/** The reply to write, and whether the server closes after writing it. */
export interface Answer {
  reply: string;
  close: boolean;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The bundle's fingerprint, or undefined when it cannot be read; an unreadable bundle counts as rebuilt. */
function fingerprintOf(serving: Serving): string | undefined {
  try {
    return serving.fingerprint();
  } catch {
    return undefined;
  }
}

/** A run's output, or exit 1 with the message when the run threw; the server keeps serving either way. */
async function outputOf(
  serving: Serving,
  request: HookRequest,
): Promise<HookOutput> {
  try {
    return await serving.execute(request);
  } catch (error) {
    return { code: 1, stdout: "", stderr: `${messageOf(error)}\n` };
  }
}

/** Answers one request read from the wire, given the fingerprint the server started with. */
export async function answerRequest(
  text: string,
  started: string,
  serving: Serving,
): Promise<Answer> {
  if (fingerprintOf(serving) !== started) {
    return { reply: encodeReply({ kind: "decline" }), close: true };
  }
  const request = parseRequest(text);
  if (request === undefined) {
    return { reply: encodeReply({ kind: "decline" }), close: false };
  }
  const output = await outputOf(serving, request);
  return {
    reply: encodeReply({ kind: "output", ...output }),
    close: false,
  };
}
