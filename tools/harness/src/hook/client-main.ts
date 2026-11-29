// The hook client's whole call (#2354): the resident server's output when it answers; otherwise, when no
// server listens or its socket is stale, a start of one for the next call; then the bundle run for this one.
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
import { socketDirFor, trustSocket, type TrustFs } from "./socket-trust.js";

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
  /** Runs the bundle for this call with the stdin given; undefined when it cannot be run at all. */
  runBundle: (
    bundle: string,
    argv: string[],
    stdin: string,
  ) => HookOutput | undefined;
}

/** Runs the bundle for this call, or exits 1 with the reason when it cannot be run. */
function bundleRun(
  io: ClientIo,
  bundle: string,
  argv: string[],
  stdin: string,
): HookOutput {
  return (
    io.runBundle(bundle, argv, stdin) ?? {
      code: 1,
      stdout: "",
      stderr: `[hook] could not run the harness bundle at ${bundle}. Fix: run \`npm ci --prefix tools/harness && mise run harness-build\`.\n`,
    }
  );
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
  if (outcome.kind === "stale") {
    io.unlink(socket);
  }
  if (outcome.kind === "absent" || outcome.kind === "stale") {
    io.startServer(bundle, socket);
  }
  return bundleRun(io, bundle, argv, stdin);
}
