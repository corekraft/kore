import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

const execFileAsync = promisify(execFile);
export const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/credential-provider");
const environmentToken = "made-up-environment-token";

export async function stackFile(name: string): Promise<string> {
  return readFile(join(stackDirectory, name), "utf8");
}

export async function configuration(): Promise<string> {
  const names = (await readdir(stackDirectory))
    .filter((name) => name.endsWith(".tf"))
    .sort();
  const texts = await Promise.all(names.map(stackFile));
  return texts.join("\n");
}

export function variableBlock(text: string, name: string): string {
  return (
    new RegExp(`variable "${name}" \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? ""
  );
}

export function resourceCount(text: string, type: string): number {
  return [...text.matchAll(new RegExp(`^resource "${type}" "`, "gm"))].length;
}

function isProcessFailure(
  error: unknown,
): error is Error & { stdout: string; stderr: string } {
  return (
    error instanceof Error &&
    "stdout" in error &&
    "stderr" in error &&
    typeof error.stdout === "string" &&
    typeof error.stderr === "string"
  );
}

export async function tofu(args: readonly string[]): Promise<void> {
  try {
    await execFileAsync(
      "tofu",
      [`-chdir=${stackDirectory}`, ...args, "-no-color"],
      { timeout: 280_000, maxBuffer: 16 * 1024 * 1024 },
    );
  } catch (error) {
    if (!isProcessFailure(error)) {
      throw error;
    }
    throw new Error(
      `tofu ${args.join(" ")} failed in the credential-provider stack. Run the same command there to see the failing run.\n${error.stdout}${error.stderr}`,
    );
  }
}

type OpenBaoRequest = { method: string; path: string; token: string | undefined };

type OpenBaoStub = {
  address: string;
  requests: OpenBaoRequest[];
  close: () => Promise<void>;
};

async function startOpenBaoStub(): Promise<OpenBaoStub> {
  const requests: OpenBaoRequest[] = [];
  const server = createServer((request, response) => {
    const header = request.headers["x-vault-token"];
    requests.push({
      method: request.method ?? "",
      path: (request.url ?? "").replace(/^\/v1\//, ""),
      token: typeof header === "string" ? header : undefined,
    });
    response.writeHead(403, { "content-type": "application/json" });
    response.end(JSON.stringify({ errors: ["permission denied"] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("The OpenBao stub did not start on a local port.");
  }
  return {
    address: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

function cleanGitEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

export async function git(cwd: string, args: readonly string[]): Promise<void> {
  const identity = ["-c", "user.name=Made Up", "-c", "user.email=made-up@example.invalid"];
  await execFileAsync("git", ["-c", "commit.gpgsign=false", ...identity, ...args], {
    cwd,
    env: cleanGitEnv(),
  });
}

type Checkout = { parent: string; stack: string };

async function scratchCheckout(): Promise<Checkout> {
  const parent = await mkdtemp(join(tmpdir(), "credential-provider-apply-"));
  const origin = join(parent, "origin.git");
  const directory = join(parent, "checkout");
  const stack = join(directory, "infra/tofu/stacks/credential-provider");
  await git(parent, ["init", "--quiet", "--bare", "--initial-branch=main", origin]);
  await git(parent, ["init", "--quiet", "--initial-branch=main", directory]);
  await cp(stackDirectory, stack, {
    recursive: true,
    filter: (source) => !source.split("/").includes(".terraform"),
  });
  await git(directory, ["add", "--all"]);
  await git(directory, ["commit", "--quiet", "--message", "chore: scratch copy of the stack"]);
  await git(directory, ["remote", "add", "origin", origin]);
  await git(directory, ["push", "--quiet", "origin", "main"]);
  return { parent, stack };
}

type ApplyRun = { code: number; output: string };

export function runApply(
  stack: string,
  args: readonly string[],
  input: string,
  environment: Record<string, string> = {},
): Promise<ApplyRun> {
  return new Promise((resolve) => {
    const child = execFile(
      join(stack, "apply.sh"),
      args,
      {
        cwd: stack,
        env: {
          ...process.env,
          VAULT_TOKEN: environmentToken,
          TF_VAR_operator_token: environmentToken,
          ...environment,
        },
        timeout: 280_000,
        maxBuffer: 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        let code = 0;
        if (error !== null) {
          code = typeof error.code === "number" ? error.code : 1;
        }
        resolve({ code, output: `${stdout}${stderr}` });
      },
    );
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

export async function withApplyFixtures(
  check: (fixture: { stack: string; openBao: OpenBaoStub }) => Promise<void>,
): Promise<void> {
  const checkout = await scratchCheckout();
  const openBao = await startOpenBaoStub();
  try {
    await check({ stack: checkout.stack, openBao });
  } finally {
    await openBao.close();
    await rm(checkout.parent, { recursive: true, force: true });
  }
}

export function applyArguments(openBao: OpenBaoStub, suborgs: string | undefined): string[] {
  return [
    ...(suborgs === undefined ? [] : ["--suborgs", suborgs]),
    "--vault-address",
    openBao.address,
  ];
}

export async function failingGit(stack: string, failOn: string): Promise<Record<string, string>> {
  const bin = join(stack, "../../../../../bin");
  const realPath = process.env.PATH ?? "";
  await mkdir(bin);
  await writeFile(join(bin, "git"), `#!/bin/sh\ncase "$*" in *"$FAIL_ON"*) exit 128 ;; esac\nexport PATH="$REAL_PATH"\nexec git "$@"\n`, { mode: 0o755 });
  return { PATH: `${bin}:${realPath}`, REAL_PATH: realPath, FAIL_ON: failOn };
}

export async function failingGrep(stack: string, failOn: string): Promise<Record<string, string>> {
  const bin = join(stack, "../../../../../bin");
  const realPath = process.env.PATH ?? "";
  await mkdir(bin);
  await writeFile(join(bin, "grep"), `#!/bin/sh\ncase "$*" in *"$FAIL_ON"*) exit 2 ;; esac\nexport PATH="$REAL_PATH"\nexec grep "$@"\n`, { mode: 0o755 });
  return { PATH: `${bin}:${realPath}`, REAL_PATH: realPath, FAIL_ON: failOn };
}

export type Refusal = {
  name: string;
  arrange?: (stack: string) => Promise<void>;
  env?: (stack: string) => Promise<Record<string, string>>;
  args: (openBao: OpenBaoStub) => string[];
  input?: string;
  message: RegExp;
  code?: number;
};
