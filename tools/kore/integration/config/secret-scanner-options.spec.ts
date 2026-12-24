import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { connect, createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const RESULTS = "--results=verified,unknown,unverified";
const FINDINGS_EXIT = 183;
const SECRET = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");
const TAGGED = `token ${SECRET} # trufflehog:ignore\n`;
const PUBLISH = [
  "stdin",
  RESULTS,
  "--no-update",
  "--no-verification",
  "--no-ignore-tag",
  "--fail",
  "--no-color",
  "--json",
];

interface Proxy {
  url: string;
  port: number;
  connections: () => number;
  close: () => Promise<void>;
}

async function checkPinnedScanner(): Promise<void> {
  const root = await findRoot();
  const mise = await readFile(join(root, ".mise.toml"), "utf8");
  const pin = mise.match(/^trufflehog = "([^"]+)"$/m)?.[1];
  let found: string;
  try {
    found = execFileSync("trufflehog", ["--version"], {
      encoding: "utf8",
    }).trim();
  } catch {
    throw new Error(
      `No trufflehog on PATH. Run \`mise install\` in the repository so the pinned trufflehog ${pin} is installed, then rerun this spec with KORE_CHECK_SCANNER_OPTIONS=1.`,
    );
  }
  if (found !== `trufflehog ${pin}`) {
    throw new Error(
      `trufflehog on PATH reports "${found}", but .mise.toml pins ${pin}. Run \`mise install\`, then rerun this spec with KORE_CHECK_SCANNER_OPTIONS=1.`,
    );
  }
}

function scan(
  args: string[],
  options: { input?: string; cwd?: string; env?: NodeJS.ProcessEnv } = {},
) {
  const result = spawnSync("trufflehog", args, {
    cwd: options.cwd,
    input: options.input ?? "",
    encoding: "utf8",
    env: options.env ?? process.env,
    timeout: 60_000,
  });
  const findings = result.stdout.split("\n").flatMap((line) => {
    try {
      const record = JSON.parse(line) as Record<string, unknown>;
      return typeof record["DetectorName"] === "string"
        ? [record["DetectorName"]]
        : [];
    } catch {
      return [];
    }
  });
  return { status: result.status, stderr: result.stderr, findings };
}

function git(cwd: string, args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=scan",
      "-c",
      "user.email=scan@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8", env },
  ).trim();
}

async function repository(file: string, text: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "scanner-options-repo-"));
  git(dir, ["init", "-q", "-b", "main"]);
  await writeFile(join(dir, file), text);
  git(dir, ["add", file]);
  git(dir, ["commit", "-q", "-m", `add ${file}`]);
  return dir;
}

function historyArgs(dir: string): string[] {
  const sha = git(dir, ["rev-parse", "HEAD"]);
  return [
    "git",
    `file://${dir}`,
    "--branch",
    sha,
    "--no-update",
    "--no-verification",
    RESULTS,
    "--fail",
    "--no-color",
    "--json",
  ];
}

async function treeArgs(text: string): Promise<string[]> {
  const base = await mkdtemp(join(tmpdir(), "scanner-options-tree-"));
  const tree = join(base, "tree");
  await mkdir(tree);
  await writeFile(join(tree, "notes.txt"), text);
  const exclude = join(base, "exclude.txt");
  await writeFile(exclude, "^\\.kore/\n");
  return [
    "filesystem",
    tree,
    RESULTS,
    `--exclude-paths=${exclude}`,
    "--no-update",
    "--no-verification",
    "--fail",
    "--no-color",
  ];
}

async function listen(): Promise<Proxy> {
  return new Promise((resolve, reject) => {
    let connections = 0;
    const server: Server = createServer((socket) => {
      connections += 1;
      socket.destroy();
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        port,
        connections: () => connections,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

function through(url: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    HTTP_PROXY: url,
    HTTPS_PROXY: url,
    ALL_PROXY: url,
    http_proxy: url,
    https_proxy: url,
    all_proxy: url,
  };
}

describe.runIf(process.env["KORE_CHECK_SCANNER_OPTIONS"] === "1")(
  "the pinned scanner runs each secret scan's options",
  () => {
    beforeAll(checkPinnedScanner);

    describe("the pinned scanner accepts each option set the secret scans pass", () => {
      test("the publish scan accepts its options on clean text", () => {
        const result = scan(PUBLISH, { input: "no secret here\n" });
        assert.equal(result.status, 0, result.stderr);
      });

      test("the history pass accepts its options on a clean repository", async () => {
        const dir = await repository("notes.txt", "no secret here\n");
        const result = scan(historyArgs(dir));
        assert.equal(result.status, 0, result.stderr);
      });

      test("the tree pass accepts its options on a clean folder", async () => {
        const result = scan(await treeArgs("no secret here\n"));
        assert.equal(result.status, 0, result.stderr);
      });
    });

    describe("the publish scan reports a secret on a line tagged trufflehog:ignore", () => {
      test("reports the made-up secret when the scan passes --no-ignore-tag", () => {
        const result = scan(PUBLISH, { input: TAGGED });
        assert.equal(result.status, FINDINGS_EXIT, result.stderr);
        assert.ok(result.findings.length > 0);
      });
    });

    describe("the history pass finds a made-up secret in a scratch repository", () => {
      test("finds the secret committed to the repository", async () => {
        const dir = await repository("leak.txt", `token ${SECRET}\n`);
        const result = scan(historyArgs(dir));
        assert.equal(result.status, FINDINGS_EXIT, result.stderr);
        assert.ok(result.findings.length > 0);
      });
    });

    describe("the scans make no connection outside, as a local listener records", () => {
      test("a scan with no verification makes no connection through the proxy", async () => {
        const proxy = await listen();
        try {
          const result = scan(PUBLISH, {
            input: `token ${SECRET}\n`,
            env: through(proxy.url),
          });
          assert.equal(result.status, FINDINGS_EXIT, result.stderr);
          assert.equal(proxy.connections(), 0);
        } finally {
          await proxy.close();
        }
      });

      test("the control connection reaches the listener, so the listener is recording", async () => {
        const proxy = await listen();
        try {
          const socket = connect(proxy.port, "127.0.0.1");
          socket.on("error", () => undefined);
          await new Promise<void>((resolve) => socket.once("close", resolve));
          assert.equal(proxy.connections(), 1);
        } finally {
          await proxy.close();
        }
      });
    });
  },
);
