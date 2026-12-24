import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import {
  createServer as createHttpServer,
  type Server as HttpServer,
} from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const RESULTS = "--results=verified,unknown,unverified";
const FINDINGS_EXIT = 183;
const SECRET = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");
const TAGGED = `token ${SECRET} # trufflehog:ignore\n`;
const CONTROL_VALUE = ["kctl", "abcdefghijklmnopqrstuvwx"].join("_");
const CONTROL_TEXT = `token ${CONTROL_VALUE}\n`;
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

interface Listener {
  port: number;
  requests: () => number;
  close: () => Promise<void>;
}

interface Scan {
  status: number | null;
  stderr: string;
  findings: string[];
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

function findingsOf(stdout: string): string[] {
  return stdout.split("\n").flatMap((line) => {
    try {
      const record = JSON.parse(line) as Record<string, unknown>;
      return typeof record["DetectorName"] === "string"
        ? [record["DetectorName"]]
        : [];
    } catch {
      return [];
    }
  });
}

function scan(args: string[], input = ""): Promise<Scan> {
  return new Promise((resolve, reject) => {
    const child = spawn("trufflehog", args);
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (status) => {
      resolve({ status, stderr, findings: findingsOf(stdout) });
    });
    child.stdin.end(input);
  });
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

async function listen(): Promise<Listener> {
  return new Promise((resolve, reject) => {
    let requests = 0;
    const server: HttpServer = createHttpServer((_request, response) => {
      requests += 1;
      response.writeHead(401).end();
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        port,
        requests: () => requests,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

async function detectorConfig(port: number): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "scanner-options-detector-"));
  const path = join(dir, "detector.yaml");
  await writeFile(
    path,
    [
      "detectors:",
      "  - name: KoreControl",
      "    keywords:",
      '      - "kctl_"',
      "    regex:",
      '      token: "kctl_[a-z]{24}"',
      "    verify:",
      `      - endpoint: "http://127.0.0.1:${port}/"`,
      "        unsafe: true",
      "",
    ].join("\n"),
  );
  return path;
}

function withConfig(args: string[], config: string): string[] {
  return [...args, `--config=${config}`];
}

function verifying(args: string[]): string[] {
  return args.filter((arg) => arg !== "--no-verification");
}

const enabled = process.env["KORE_CHECK_SCANNER_OPTIONS"] === "1";

function scannerSuite(name: string, tests: () => void): void {
  describe.runIf(enabled)(name, () => {
    beforeAll(checkPinnedScanner);
    tests();
  });
}

scannerSuite("the pinned scanner accepts each option set the secret scans pass", () => {
  test("the publish scan accepts its options on clean text", async () => {
    const result = await scan(PUBLISH, "no secret here\n");
    assert.equal(result.status, 0, result.stderr);
  });

  test("the history pass accepts its options on a clean repository", async () => {
    const dir = await repository("notes.txt", "no secret here\n");
    const result = await scan(historyArgs(dir));
    assert.equal(result.status, 0, result.stderr);
  });

  test("the tree pass accepts its options on a clean folder", async () => {
    const result = await scan(await treeArgs("no secret here\n"));
    assert.equal(result.status, 0, result.stderr);
  });
});

scannerSuite("the publish scan reports a secret on a line tagged trufflehog:ignore", () => {
  test("reports the made-up secret when the scan passes --no-ignore-tag", async () => {
    const result = await scan(PUBLISH, TAGGED);
    assert.equal(result.status, FINDINGS_EXIT, result.stderr);
    assert.ok(result.findings.length > 0);
  });
});

scannerSuite("the history pass finds a made-up secret in a scratch repository", () => {
  test("finds the secret committed to the repository", async () => {
    const dir = await repository("leak.txt", `token ${SECRET}\n`);
    const result = await scan(historyArgs(dir));
    assert.equal(result.status, FINDINGS_EXIT, result.stderr);
    assert.ok(result.findings.length > 0);
  });
});

scannerSuite("the publish scan sends no verification request with its options, as a local listener counts", () => {
  test("the publish scan sends no request with its options, and one without --no-verification", async () => {
    const listener = await listen();
    try {
      const config = await detectorConfig(listener.port);
      const quiet = await scan(withConfig(PUBLISH, config), CONTROL_TEXT);
      assert.equal(quiet.status, FINDINGS_EXIT, quiet.stderr);
      assert.equal(listener.requests(), 0);
      await scan(withConfig(verifying(PUBLISH), config), CONTROL_TEXT);
      assert.ok(listener.requests() >= 1);
    } finally {
      await listener.close();
    }
  });
});

scannerSuite("the history pass sends no verification request with its options, as a local listener counts", () => {
  test("the history pass sends no request with its options, and one without --no-verification", async () => {
    const listener = await listen();
    try {
      const config = await detectorConfig(listener.port);
      const dir = await repository("notes.txt", CONTROL_TEXT);
      const args = historyArgs(dir);
      const quiet = await scan(withConfig(args, config));
      assert.equal(quiet.status, FINDINGS_EXIT, quiet.stderr);
      assert.equal(listener.requests(), 0);
      await scan(withConfig(verifying(args), config));
      assert.ok(listener.requests() >= 1);
    } finally {
      await listener.close();
    }
  });
});

scannerSuite("the tree pass sends no verification request with its options, as a local listener counts", () => {
  test("the tree pass sends no request with its options, and one without --no-verification", async () => {
    const listener = await listen();
    try {
      const config = await detectorConfig(listener.port);
      const args = await treeArgs(CONTROL_TEXT);
      const quiet = await scan(withConfig(args, config));
      assert.equal(quiet.status, FINDINGS_EXIT, quiet.stderr);
      assert.equal(listener.requests(), 0);
      await scan(withConfig(verifying(args), config));
      assert.ok(listener.requests() >= 1);
    } finally {
      await listener.close();
    }
  });
});
