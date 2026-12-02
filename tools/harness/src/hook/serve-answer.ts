import {
  encodeReply,
  parseRequest,
  type HookOutput,
  type HookRequest,
} from "./serve-protocol.js";

export interface Serving {
  fingerprint(): string;
  execute(request: HookRequest): Promise<HookOutput>;
}

export interface Answer {
  reply: string;
  close: boolean;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function fingerprintOf(serving: Serving): string | undefined {
  try {
    return serving.fingerprint();
  } catch {
    return undefined;
  }
}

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
