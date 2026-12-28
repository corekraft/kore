import type { Server, Socket } from "node:net";
import { parseArgs } from "node:util";
import { readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { tokenAnswer, type TokenAnswer } from "./token-answer.js";

const FLAG = "runner-access-token";
const CALLER_MODE = 0o660;
const USAGE =
  "Usage: runner-token --token-url <https url> --client-id <id> --socket <path> --flags-root <checkout>\n";

export interface RunnerTokenDeps {
  env: Readonly<Record<string, string | undefined>>;
  fs: FileSystem;
  fetch: typeof fetch;
  createServer: (listener: (connection: Socket) => void) => Server;
  chmod: (path: string, mode: number) => Promise<void>;
  write: (text: string) => void;
  writeError: (text: string) => void;
}

type Options = NonNullable<ReturnType<typeof optionsOf>>;

async function flagOn(deps: RunnerTokenDeps, flagsRoot: string) {
  const overlay = await readOverlay(deps.fs, flagsRoot, "local");
  return overlay.features[FLAG] === true;
}

const unread = (error: unknown) =>
  `The flag ${FLAG} was not read: ${(error as Error).message}`;

async function answerFor(
  options: Options,
  deps: RunnerTokenDeps,
  credentials: string,
): Promise<TokenAnswer> {
  try {
    if (!(await flagOn(deps, options.flagsRoot))) {
      return {
        error: `The flag ${FLAG} is off, so this program gives no token. Turn it on in the local overlay under --flags-root after owner-main approves the access, then ask again.`,
      };
    }
  } catch (error) {
    return { error: unread(error) };
  }
  return tokenAnswer(
    { readFile: (path) => deps.fs.readFile(path), fetch: deps.fetch },
    { tokenUrl: options.tokenUrl, clientId: options.clientId },
    credentials,
  );
}

function callerServer(
  options: Options,
  deps: RunnerTokenDeps,
  credentials: string,
): Server {
  return deps.createServer((connection) => {
    connection.on("error", () => connection.destroy());
    void answerFor(options, deps, credentials).then((answer) => {
      if ("error" in answer) {
        deps.writeError(`${answer.error}\n`);
      }
      connection.end(`${JSON.stringify(answer)}\n`);
    });
  });
}

function optionsOf(args: readonly string[]) {
  try {
    const { values } = parseArgs({
      args: [...args],
      options: {
        "token-url": { type: "string" },
        "client-id": { type: "string" },
        socket: { type: "string" },
        "flags-root": { type: "string" },
      },
    });
    const tokenUrl = values["token-url"];
    const clientId = values["client-id"];
    const socket = values.socket;
    const flagsRoot = values["flags-root"];
    return tokenUrl && clientId && socket && flagsRoot
      ? { tokenUrl, clientId, socket, flagsRoot }
      : undefined;
  } catch {
    return undefined;
  }
}

async function listen(
  server: Server,
  deps: RunnerTokenDeps,
  socket: string,
): Promise<void> {
  await deps.fs.remove(socket);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socket, () => {
      server.off("error", reject);
      resolve();
    });
  });
  await deps.chmod(socket, CALLER_MODE);
}

export async function runnerTokenCommand(
  args: readonly string[],
  deps: RunnerTokenDeps,
): Promise<number> {
  const refuse = (text: string, code = 1) => {
    deps.writeError(`${text}\n`);
    return code;
  };
  const options = optionsOf(args);
  if (options === undefined) {
    deps.writeError(USAGE);
    return 2;
  }
  let on: boolean;
  try {
    on = await flagOn(deps, options.flagsRoot);
  } catch (error) {
    return refuse(unread(error));
  }
  if (!on) {
    deps.write(
      `The flag ${FLAG} is off, so this program does nothing. It turns on in the local overlay under --flags-root, after owner-main approves the access.\n`,
    );
    return 0;
  }
  const credentials = deps.env["CREDENTIALS_DIRECTORY"];
  if (!credentials) {
    return refuse(
      "CREDENTIALS_DIRECTORY is not set. Start this program from its systemd unit, which loads the credential.",
    );
  }
  if (!options.tokenUrl.startsWith("https://")) {
    return refuse(
      "--token-url does not start with https://. Give the https token endpoint of the realm.",
    );
  }
  const server = callerServer(options, deps, credentials);
  try {
    await listen(server, deps, options.socket);
  } catch (error) {
    server.close();
    return refuse(
      `Cannot listen for callers: ${(error as Error).message}. Fix the directory of --socket, then restart the unit.`,
    );
  }
  deps.write("Ready to answer callers.\n");
  return 0;
}
