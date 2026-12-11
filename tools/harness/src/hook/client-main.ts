import {
  askServer,
  sessionOf,
  socketFor,
  type ClientNet,
  type Timers,
} from "./serve-client.js";
import type { HookOutput, HookRequest } from "./serve-protocol.js";
import {
  socketDirFor,
  trustSocket,
  type TrustEntry,
  type TrustFs,
} from "./socket-trust.js";

export type BundleRun =
  | { kind: "ran"; output: HookOutput }
  | { kind: "failed"; code: string | undefined; message: string };

export interface ClientIo {
  net: ClientNet;
  timers: Timers;
  timeoutMs: number;
  tmpdir: string;
  runtimeDir: string | undefined;
  uid: number | undefined;
  lstat: TrustFs["lstat"];
  mkdir: TrustFs["mkdir"];
  cwd: string;
  env: Record<string, string>;
  cpuMs: () => number;
  readStdin: () => Promise<string>;
  unlink: (path: string) => void;
  startServer: (bundle: string, socket: string) => void;
  runBundle: (bundle: string, argv: string[], stdin: string) => BundleRun;
}

function fixFor(
  code: string | undefined,
  bundle: string,
  argv: string[],
): string {
  if (code === "ENOENT") {
    return "run `npm ci --prefix tools/harness && mise run harness-build`";
  }
  if (code === "ENOBUFS") {
    return `the hook printed more than the client reads; run \`node ${[bundle, ...argv].join(" ")}\` directly to see its output`;
  }
  return "the host is short of processes or memory; retry once its load drops";
}

function bundleRun(
  io: ClientIo,
  bundle: string,
  argv: string[],
  stdin: string,
): HookOutput {
  const run = io.runBundle(bundle, argv, stdin);
  if (run.kind === "ran") {
    return run.output;
  }
  return {
    code: 1,
    stdout: "",
    stderr: `[hook] could not run the harness bundle at ${bundle}: ${run.message}. Fix: ${fixFor(run.code, bundle, argv)}.\n`,
  };
}

function unchanged(io: ClientIo, socket: string, probed: TrustEntry): boolean {
  try {
    const now = io.lstat(socket);
    return (
      now !== undefined &&
      now.dev === probed.dev &&
      now.ino === probed.ino &&
      now.uid === probed.uid
    );
  } catch {
    return false;
  }
}

function socketOf(
  bundle: string,
  session: string,
  io: ClientIo,
): { socket: string; trust: ReturnType<typeof trustSocket> } {
  if (io.uid === undefined) {
    return { socket: "", trust: { kind: "refused", reason: "no user id" } };
  }
  const dir = socketDirFor(io.runtimeDir, io.uid, io.tmpdir);
  const socket = socketFor(bundle, dir, session);
  const trust = trustSocket(dir, socket, {
    uid: io.uid,
    lstat: io.lstat,
    mkdir: io.mkdir,
  });
  return { socket, trust };
}

export async function clientMain(
  args: string[],
  io: ClientIo,
): Promise<HookOutput> {
  const [bundle = "", ...argv] = args;
  const stdin = await io.readStdin();
  const { socket, trust } = socketOf(bundle, sessionOf(stdin), io);
  if (trust.kind === "refused") {
    return bundleRun(io, bundle, argv, stdin);
  }
  if (trust.kind === "absent") {
    io.startServer(bundle, socket);
    return bundleRun(io, bundle, argv, stdin);
  }
  const request: HookRequest = {
    argv,
    cwd: io.cwd,
    env: io.env,
    stdin,
    clientMs: io.cpuMs(),
  };
  const outcome = await askServer(request, socket, {
    net: io.net,
    timers: io.timers,
    timeoutMs: io.timeoutMs,
  });
  if (outcome.kind === "output") {
    return outcome.output;
  }
  if (outcome.kind === "absent") {
    io.startServer(bundle, socket);
  }
  if (outcome.kind === "stale" && unchanged(io, socket, trust.entry)) {
    io.unlink(socket);
    io.startServer(bundle, socket);
  }
  return bundleRun(io, bundle, argv, stdin);
}
