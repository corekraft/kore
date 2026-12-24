import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import {
  createServer as createHttpServer,
  type Server as HttpServer,
} from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { plaintextFailures } from "../../src/delivery/plaintext-scan.js";
import { ProcessRunner } from "../../src/runtime/index.js";
import {
  RULE_FILE,
  historyArgs,
  publishArgs,
  repository,
  treeArgs,
} from "./secret-scanner-options-support.js";

const FINDINGS_EXIT = 183;
const SECRET = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");
const TAGGED = `token ${SECRET} # trufflehog:ignore\n`;
const CONTROL_VALUE = ["kctl", "abcdefghijklmnopqrstuvwx"].join("_");
const CONTROL_TEXT = `token ${CONTROL_VALUE}\n`;
const CLAUDE_KEY = ["sk-ant-", "api03-", "Ab3dEf7hIj1kLm9nOp5qRs2t"].join("");
const AGE_KEY = [
  "AGE-SECRET-KEY-1",
  "QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L".repeat(2).slice(0, 58),
].join("");
const RULED_TEXT = `token ${CLAUDE_KEY}\nkey ${AGE_KEY}\n`;
const RULE_NAMES = ["age-secret-key", "claude-token"];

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

async function rulesPath(): Promise<string> {
  return join(await findRoot(), RULE_FILE);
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
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `No trufflehog on PATH. Run \`mise install\` in the repository so the pinned trufflehog ${pin} is installed, then rerun this spec with KORE_CHECK_SCANNER_OPTIONS=1.`,
      );
    }
    const failure = error as { status?: number | null; stderr?: unknown };
    throw new Error(
      `trufflehog --version exited with code ${failure.status ?? "none"}: ${String(failure.stderr ?? error)}. Fix the cause that the output names, then rerun this spec with KORE_CHECK_SCANNER_OPTIONS=1.`,
      { cause: error },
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
      if (record["DetectorName"] === "CustomRegex") {
        const extra = record["ExtraData"] as
          Record<string, unknown> | undefined;
        return typeof extra?.["name"] === "string" ? [extra["name"]] : [];
      }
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
  return [
    ...args.filter((arg) => !arg.startsWith("--config=")),
    `--config=${config}`,
  ];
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

scannerSuite(
  "the pinned scanner accepts each option set the secret scans pass",
  () => {
    test("the publish scan accepts its options on clean text", async () => {
      const result = await scan(
        publishArgs(await rulesPath()),
        "no secret here\n",
      );
      assert.equal(result.status, 0, result.stderr);
    });

    test("the history pass accepts its options on a clean repository", async () => {
      const dir = await repository("notes.txt", "no secret here\n");
      const result = await scan(historyArgs(dir, await rulesPath()));
      assert.equal(result.status, 0, result.stderr);
    });

    test("the tree pass accepts its options on a clean folder", async () => {
      const result = await scan(
        await treeArgs("no secret here\n", await rulesPath()),
      );
      assert.equal(result.status, 0, result.stderr);
    });
  },
);

scannerSuite(
  "the publish scan reports a secret on a line tagged trufflehog:ignore",
  () => {
    test("reports the made-up secret when the scan passes --no-ignore-tag", async () => {
      const result = await scan(publishArgs(await rulesPath()), TAGGED);
      assert.equal(result.status, FINDINGS_EXIT, result.stderr);
      assert.ok(result.findings.length > 0);
    });
  },
);

scannerSuite(
  "the history pass finds a made-up secret in a scratch repository",
  () => {
    test("finds the secret committed to the repository", async () => {
      const dir = await repository("leak.txt", `token ${SECRET}\n`);
      const result = await scan(historyArgs(dir, await rulesPath()));
      assert.equal(result.status, FINDINGS_EXIT, result.stderr);
      assert.ok(result.findings.length > 0);
    });
  },
);

scannerSuite(
  "each secret scan uses the same rules: every pass finds the made-up keys of both shapes",
  () => {
    test("the publish scan finds a Claude key and an age key", async () => {
      const result = await scan(publishArgs(await rulesPath()), RULED_TEXT);
      assert.equal(result.status, FINDINGS_EXIT, result.stderr);
      assert.deepEqual([...new Set(result.findings)].sort(), RULE_NAMES);
    });

    test("the history pass finds a Claude key and an age key committed to a repository", async () => {
      const dir = await repository("keys.txt", RULED_TEXT);
      const result = await scan(historyArgs(dir, await rulesPath()));
      assert.equal(result.status, FINDINGS_EXIT, result.stderr);
      assert.deepEqual([...new Set(result.findings)].sort(), RULE_NAMES);
    });

    test("the tree pass finds a Claude key and an age key in a folder", async () => {
      const args = await treeArgs(RULED_TEXT, await rulesPath());
      const result = await scan([...args, "--json"]);
      assert.equal(result.status, FINDINGS_EXIT, result.stderr);
      assert.deepEqual([...new Set(result.findings)].sort(), RULE_NAMES);
    });
  },
);

scannerSuite(
  "each secret scan uses the same rules: the application plaintext scan reports the made-up keys of both shapes",
  () => {
    test("reports a Claude key and an age key by rule name, with the file and line", async () => {
      const dir = await mkdtemp(join(tmpdir(), "scanner-options-app-"));
      await writeFile(join(dir, "notes.txt"), RULED_TEXT);
      const source = {
        trackedPaths: async () => ["notes.txt"],
        headText: async () => RULED_TEXT,
      };
      const failures = await plaintextFailures(source, {
        runner: new ProcessRunner(),
        dir,
      });
      assert.deepEqual(failures, [
        "notes.txt:1: plaintext-secret:claude-token",
        "notes.txt:2: plaintext-secret:age-secret-key",
      ]);
    });
  },
);

scannerSuite(
  "the publish scan sends no verification request with its options, as a local listener counts",
  () => {
    test("the publish scan sends no request with its options, and one without --no-verification", async () => {
      const listener = await listen();
      try {
        const config = await detectorConfig(listener.port);
        const args = publishArgs(await rulesPath());
        const quiet = await scan(withConfig(args, config), CONTROL_TEXT);
        assert.equal(quiet.status, FINDINGS_EXIT, quiet.stderr);
        assert.equal(listener.requests(), 0);
        await scan(withConfig(verifying(args), config), CONTROL_TEXT);
        assert.ok(listener.requests() >= 1);
      } finally {
        await listener.close();
      }
    });
  },
);

scannerSuite(
  "the history pass sends no verification request with its options, as a local listener counts",
  () => {
    test("the history pass sends no request with its options, and one without --no-verification", async () => {
      const listener = await listen();
      try {
        const config = await detectorConfig(listener.port);
        const dir = await repository("notes.txt", CONTROL_TEXT);
        const args = historyArgs(dir, await rulesPath());
        const quiet = await scan(withConfig(args, config));
        assert.equal(quiet.status, FINDINGS_EXIT, quiet.stderr);
        assert.equal(listener.requests(), 0);
        await scan(withConfig(verifying(args), config));
        assert.ok(listener.requests() >= 1);
      } finally {
        await listener.close();
      }
    });
  },
);

scannerSuite(
  "the tree pass sends no verification request with its options, as a local listener counts",
  () => {
    test("the tree pass sends no request with its options, and one without --no-verification", async () => {
      const listener = await listen();
      try {
        const config = await detectorConfig(listener.port);
        const args = await treeArgs(CONTROL_TEXT, await rulesPath());
        const quiet = await scan(withConfig(args, config));
        assert.equal(quiet.status, FINDINGS_EXIT, quiet.stderr);
        assert.equal(listener.requests(), 0);
        await scan(withConfig(verifying(args), config));
        assert.ok(listener.requests() >= 1);
      } finally {
        await listener.close();
      }
    });
  },
);
