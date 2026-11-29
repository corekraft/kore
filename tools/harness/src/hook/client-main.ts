// The hook client's whole call (#2354): the resident server's output when it answers; otherwise, when no
// server listens or its socket is stale, a start of one for the next call; then the bundle run for this one.
// A stale socket is removed only while it is still the file the client probed, so a server another client
// started meanwhile keeps its socket.
// The client asks only a socket it can trust (socket-trust.ts); a refused one sends the call to the bundle.
// The bundle run is what a call that reaches neither the server nor the bundle fails from (the guard exits 2
// in harness.sh). Every side effect is passed in, so specs fake them.
import {
  askServer,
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

/** A bundle run: its output, or why the process could not be run at all (the spawn error's code and message). */
export type BundleRun =
  | { kind: "ran"; output: HookOutput }
  | { kind: "failed"; code: string | undefined; message: string };

export interface ClientIo {
  net: ClientNet;
  timers: Timers;
  /** How long the server may take before this call runs the bundle itself. */
  timeoutMs: number;
  /** The temporary directory the socket's directory lives in when there is no runtime directory. */
  tmpdir: string;
  /** The user's runtime directory ($XDG_RUNTIME_DIR), where the socket's directory lives when it is set. */
  runtimeDir: string | undefined;
  /** This user's id; undefined where the platform has none, and then no socket is trusted. */
  uid: number | undefined;
  lstat: TrustFs["lstat"];
  mkdir: TrustFs["mkdir"];
  cwd: string;
  /** The environment the server runs the call with: only what a hook needs (client-env.ts). */
  env: Record<string, string>;
  /** The CPU milliseconds this client has used so far, which the server charges to the call. */
  cpuMs: () => number;
  readStdin: () => Promise<string>;
  /** Removes a socket file a dead server left behind. */
  unlink: (path: string) => void;
  /** Starts a detached server for the bundle on the socket; it outlives this call. */
  startServer: (bundle: string, socket: string) => void;
  /** Runs the bundle for this call with the stdin given; failed, with the error, when it cannot be run at all. */
  runBundle: (bundle: string, argv: string[], stdin: string) => BundleRun;
}

/** The fix for a bundle that could not be run: a rebuild only when the program was not found. */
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

/** Runs the bundle for this call, or exits 1 with the error and its fix when it cannot be run. */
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

/** Whether the socket is still the file the trust check probed; one that cannot be read is not. */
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
    // Unreadable now: leave it, and let the next call's trust check decide.
    return false;
  }
}

/** The socket to ask and whether to trust it; refused when this user's id cannot be read. */
function socketOf(
  bundle: string,
  io: ClientIo,
): { socket: string; trust: ReturnType<typeof trustSocket> } {
  if (io.uid === undefined) {
    return { socket: "", trust: { kind: "refused", reason: "no user id" } };
  }
  const dir = socketDirFor(io.runtimeDir, io.uid, io.tmpdir);
  const socket = socketFor(bundle, dir);
  const trust = trustSocket(dir, socket, {
    uid: io.uid,
    lstat: io.lstat,
    mkdir: io.mkdir,
  });
  return { socket, trust };
}

/** Answers one hook call: the first argument is the bundle, the rest are the harness arguments. */
export async function clientMain(
  args: string[],
  io: ClientIo,
): Promise<HookOutput> {
  const [bundle = "", ...argv] = args;
  const stdin = await io.readStdin();
  const { socket, trust } = socketOf(bundle, io);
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
  // Another client may have replaced the stale socket with a live server's since the probe: leave that one.
  if (outcome.kind === "stale" && unchanged(io, socket, trust.entry)) {
    io.unlink(socket);
    io.startServer(bundle, socket);
  }
  return bundleRun(io, bundle, argv, stdin);
}
