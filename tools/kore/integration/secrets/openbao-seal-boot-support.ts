import {
  type ChildProcess,
  execFile,
  type ExecFileException,
  spawn,
  spawnSync,
} from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const SCRIPT = fileURLToPath(
  new URL(
    "../../../../infra/hosts/vps/roles/openbao/files/kore-openbao-seal-boot.sh",
    import.meta.url,
  ),
);
const SCRATCH = fileURLToPath(
  new URL("../../../../.kore/tmp/", import.meta.url),
);
export const TOKEN = ["fake", "kv", "read", "token"].join("-");
export const KEY = Buffer.alloc(32, 9).toString("base64");
export const SHORT_KEY = Buffer.alloc(16, 9).toString("base64");
const UNREACHABLE = "http://127.0.0.1:1";
export const SHM_IS_TMPFS =
  spawnSync("stat", ["-f", "-c", "%T", "/dev/shm"], {
    encoding: "utf8",
  }).stdout.trim() === "tmpfs";

export interface Run {
  status: number;
  stdout: string;
  stderr: string;
}

export interface Setup {
  flag: string;
  kvPath: string;
  storedToken: string;
  tokenMode: number;
  storedKey: string;
  unsealable: boolean;
  timeout: number;
  keyDir: "memory" | "scratch";
  precreate: boolean;
  openBaoAddr: "up" | "down";
}

const DEFAULTS: Setup = {
  flag: "on",
  kvPath: "/values/seal",
  storedToken: TOKEN,
  tokenMode: 0o400,
  storedKey: KEY,
  unsealable: true,
  timeout: 2,
  keyDir: "memory",
  precreate: false,
  openBaoAddr: "up",
};

export interface Started {
  kill: () => void;
  done: Promise<Run>;
}

type Closer = () => Promise<void>;
const closers: Closer[] = [];
const dirs: string[] = [];

export async function cleanUp(): Promise<void> {
  for (const close of closers.splice(0)) {
    await close();
  }
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function serve(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<string> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  closers.push(() => new Promise((resolve) => server.close(() => resolve())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function scratch(): string {
  mkdirSync(SCRATCH, { recursive: true });
  const dir = mkdtempSync(join(SCRATCH, "seal-boot-"));
  dirs.push(dir);
  return dir;
}

function memoryDir(): string {
  const dir = mkdtempSync("/dev/shm/kore-seal-boot-");
  dirs.push(dir);
  return dir;
}

function kvUrlOf(kvPath: string, origin: string): string {
  if (kvPath === "") {
    return "";
  }
  if (kvPath === "down") {
    return `${UNREACHABLE}/values/seal`;
  }
  return `${origin}${kvPath}`;
}

export async function holdLock(lockFile: string): Promise<void> {
  const holder = spawn(
    "flock",
    ["-x", lockFile, "-c", "echo locked; read line"],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  closers.push(
    () =>
      new Promise<void>((resolve) => {
        holder.once("exit", () => resolve());
        holder.stdin?.end();
      }),
  );
  await new Promise<void>((resolve) => holder.stdout?.once("data", resolve));
}

export async function waitUntil(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200 && !condition(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export async function harness(overrides: Partial<Setup> = {}) {
  const options = { ...DEFAULTS, ...overrides };
  const requests: string[] = [];
  const origin = await serve((request, response) => {
    requests.push(request.url ?? "");
    if (request.headers.authorization !== ["Bearer", TOKEN].join(" ")) {
      response.writeHead(403).end("denied");
      return;
    }
    if (request.url !== "/values/seal") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200).end(`${options.storedKey}\n`);
  });
  const dir = options.keyDir === "memory" ? memoryDir() : scratch();
  const keyFile = join(dir, "static-seal.key");
  if (options.precreate) {
    writeFileSync(keyFile, "previous\n");
  }
  const openBaoPolls: boolean[] = [];
  const openBao = await serve((_request, response) => {
    const unsealed =
      options.unsealable &&
      existsSync(keyFile) &&
      readFileSync(keyFile, "utf8").trim() === KEY;
    openBaoPolls.push(existsSync(keyFile));
    response
      .writeHead(unsealed ? 200 : 503)
      .end(JSON.stringify({ sealed: !unsealed }));
  });
  const tokenFile = join(scratch(), "kv-read-token");
  writeFileSync(tokenFile, `${options.storedToken}\n`);
  chmodSync(tokenFile, options.tokenMode);
  const env = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    KORE_OPENBAO_FLAG: options.flag,
    KORE_OPENBAO_KV_URL: kvUrlOf(options.kvPath, origin),
    KORE_OPENBAO_ADDR: options.openBaoAddr === "down" ? UNREACHABLE : openBao,
    KORE_OPENBAO_TOKEN_FILE: tokenFile,
    KORE_OPENBAO_KEY_FILE: keyFile,
    KORE_OPENBAO_UNSEAL_TIMEOUT: String(options.timeout),
  };
  const run = () => runScript(env);
  const start = () => startScript(env);
  const allowUnseal = () => {
    options.unsealable = true;
  };
  return {
    run,
    start,
    allowUnseal,
    keyFile,
    lockFile: join(dir, "static-seal.lock"),
    requests,
    openBaoPolls,
  };
}

function runScript(env: Record<string, string>): Promise<Run> {
  return startScript(env).done;
}

function startScript(env: Record<string, string>): Started {
  let child: ChildProcess | undefined;
  const done = new Promise<Run>((resolve) => {
    child = execFile(
      "sh",
      [SCRIPT],
      { env, encoding: "utf8", timeout: 60_000 },
      (error, stdout, stderr) => {
        resolve({ status: statusOf(error), stdout, stderr });
      },
    );
  });
  return { kill: () => child?.kill("SIGKILL"), done };
}

function statusOf(error: ExecFileException | null): number {
  if (error === null) {
    return 0;
  }
  return typeof error.code === "number" ? error.code : 1;
}

export function output(result: Run): string {
  return `${result.stdout}${result.stderr}`;
}
