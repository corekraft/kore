import { createHash } from "node:crypto";
import {
  parseReply,
  type HookOutput,
  type HookRequest,
} from "./serve-protocol.js";

export interface ClientSocket {
  setEncoding: (encoding: "utf8") => void;
  on: (event: string, handler: (...args: unknown[]) => void) => ClientSocket;
  end: (data?: string) => void;
  destroy: () => void;
}

export interface ClientNet {
  connect: (path: string) => ClientSocket;
}

export interface Timers {
  set: (callback: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

export interface AskOptions {
  net: ClientNet;
  timers: Timers;
  timeoutMs: number;
}

export type Outcome =
  | { kind: "output"; output: HookOutput }
  | { kind: "absent" }
  | { kind: "stale" }
  | { kind: "unavailable" };

const SESSION_ID = /^[A-Za-z0-9._-]{1,128}$/;

export function sessionOf(stdin: string): string {
  let value: unknown;
  try {
    value = JSON.parse(stdin);
  } catch {
    return "";
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return "";
  }
  const session = (value as Record<string, unknown>)["session_id"];
  return typeof session === "string" && SESSION_ID.test(session) ? session : "";
}

export function socketFor(bundle: string, dir: string, session = ""): string {
  const key = session === "" ? bundle : `${bundle}\n${session}`;
  const digest = createHash("sha256").update(key).digest("hex").slice(0, 16);
  return `${dir.replace(/\/+$/, "")}/${digest}.sock`;
}

const UNAVAILABLE: Outcome = { kind: "unavailable" };

function outcomeOf(text: string): Outcome {
  const reply = parseReply(text);
  if (reply === undefined || reply.kind === "decline") {
    return UNAVAILABLE;
  }
  return {
    kind: "output",
    output: { code: reply.code, stdout: reply.stdout, stderr: reply.stderr },
  };
}

function failureOf(error: unknown): Outcome {
  const code = (error as { code?: unknown } | undefined)?.code;
  if (code === "ENOENT") {
    return { kind: "absent" };
  }
  if (code === "ECONNREFUSED") {
    return { kind: "stale" };
  }
  return UNAVAILABLE;
}

export function askServer(
  request: HookRequest,
  socket: string,
  options: AskOptions,
): Promise<Outcome> {
  return new Promise((resolve) => {
    let text = "";
    let settled = false;
    let timer: unknown;
    const finish = (outcome: Outcome) => {
      if (!settled) {
        settled = true;
        options.timers.clear(timer);
        resolve(outcome);
      }
    };
    const connection = options.net.connect(socket);
    timer = options.timers.set(() => {
      finish(UNAVAILABLE);
      connection.destroy();
    }, options.timeoutMs);
    connection.setEncoding("utf8");
    connection.on("connect", () => {
      connection.end(JSON.stringify(request));
    });
    connection.on("data", (chunk) => {
      text += String(chunk);
    });
    connection.on("end", () => {
      finish(outcomeOf(text));
    });
    connection.on("error", (error) => {
      finish(failureOf(error));
    });
    connection.on("close", () => {
      finish(UNAVAILABLE);
    });
  });
}
