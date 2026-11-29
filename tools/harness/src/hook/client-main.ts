// The hook client's whole call (#2354): the resident server's output when it answers; otherwise, when no
// server listens or its socket is stale, a start of one for the next call; then the bundle run for this one.
// The bundle run is what a call that reaches neither the server nor the bundle fails from (the guard exits 2
// in harness.sh). Every side effect is passed in, so specs fake them.
import {
  askServer,
  socketFor,
  type ClientNet,
  type Timers,
} from "./serve-client.js";
import type { HookOutput, HookRequest } from "./serve-protocol.js";

export interface ClientIo {
  net: ClientNet;
  timers: Timers;
  /** How long the server may take before this call runs the bundle itself. */
  timeoutMs: number;
  /** The temporary directory the socket lives in. */
  tmpdir: string;
  cwd: string;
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

/** Answers one hook call: the first argument is the bundle, the rest are the harness arguments. */
export async function clientMain(
  args: string[],
  io: ClientIo,
): Promise<HookOutput> {
  const [bundle = "", ...argv] = args;
  const stdin = await io.readStdin();
  const socket = socketFor(bundle, io.tmpdir);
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
  return (
    io.runBundle(bundle, argv, stdin) ?? {
      code: 1,
      stdout: "",
      stderr: `[hook] could not run the harness bundle at ${bundle}. Fix: run \`npm ci --prefix tools/harness && mise run harness-build\`.\n`,
    }
  );
}
