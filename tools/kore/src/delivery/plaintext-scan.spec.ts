import { beforeEach, expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { detectDocument, type Finding } from "./plaintext-document.js";
import { plaintextFailures, type PlaintextSource } from "./plaintext-scan.js";
import { secretRuleFile } from "./secret-rules.js";

vi.mock("./plaintext-document.js");
vi.mock("../config/index.js", () => ({
  findRoot: vi.fn(async () => "/repo"),
}));
vi.mock("./secret-rules.js", () => ({
  secretRuleFile: vi.fn(() => "/repo/tools/image-secret-scan/rules.yaml"),
}));

const RULE_FILE = "/repo/tools/image-secret-scan/rules.yaml";
const dir = "/work/leads";
const TOKEN = "sk_live_fixture-never-printed";

const PEM = [
  "-----BEGIN RSA PRIVATE KEY-----",
  "MIIBOgIBAAJBAKj34GkxFhD9",
  "-----END RSA PRIVATE KEY-----",
].join("\n");

const SOPS = [
  "db:",
  "    password: ENC[AES256_GCM,data:Xq8f2A==,iv:abc=,tag:def=,type:str]",
  "sops:",
  "    kms: []",
  '    lastmodified: "2026-11-30T10:00:00Z"',
  "    mac: ENC[AES256_GCM,data:ghi=,iv:jkl=,tag:mno=,type:str]",
  "    version: 3.9.0",
].join("\n");

const REFERENCES = [
  "env:",
  "  - name: DATABASE_PASSWORD",
  "    valueFrom:",
  "      secretKeyRef:",
  "        name: leads-db",
  "        key: password",
  "  - name: API_TOKEN_FILE",
  "    value: /run/secrets/api-token",
].join("\n");

const LITERAL = ["name: leads", `stripe: ${TOKEN}`].join("\n");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(detectDocument).mockReturnValue([]);
});

function tree(files: Record<string, string>): PlaintextSource {
  return {
    trackedPaths: async () => Object.keys(files),
    headText: async (path) => files[path] ?? "",
  };
}

function trufflehog(outcome: { stdout: string } | Error) {
  const run = vi.fn<Runner["run"]>();
  if (outcome instanceof Error) {
    run.mockRejectedValueOnce(outcome);
  } else {
    run.mockResolvedValueOnce({ stdout: outcome.stdout, stderr: "", code: 0 });
  }
  return { run } satisfies Runner;
}

const finding = (file: string, line: number, detector: string) =>
  JSON.stringify({
    SourceMetadata: { Data: { Filesystem: { file, line } } },
    DetectorName: detector,
    Raw: TOKEN,
  });

async function errorOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

test("a literal token is reported as file and line only, and the value never appears in the report", async () => {
  const runner = trufflehog({
    stdout: `${finding(`${dir}/config.yaml`, 2, "Stripe")}\n`,
  });
  const report = await plaintextFailures(tree({ "config.yaml": LITERAL }), {
    runner,
    dir,
  });
  expect(report).toEqual(["config.yaml:2: plaintext-secret:Stripe"]);
  expect(JSON.stringify(report)).not.toContain(TOKEN);
});

test("each tracked file's HEAD text goes to the document detector, by its path", async () => {
  const runner = trufflehog({ stdout: "" });
  await plaintextFailures(
    tree({ "config.yaml": LITERAL, "certs/app.key": `${PEM}\n` }),
    { runner, dir },
  );
  expect(detectDocument).toHaveBeenCalledWith("config.yaml", LITERAL);
  expect(detectDocument).toHaveBeenCalledWith("certs/app.key", `${PEM}\n`);
});

test("the scanner runs once over the tracked files' paths in the app directory, without network or update", async () => {
  const runner = trufflehog({ stdout: "" });
  await plaintextFailures(
    tree({ "config.yaml": LITERAL, "deploy/app.yaml": REFERENCES }),
    { runner, dir },
  );
  expect(runner.run).toHaveBeenCalledTimes(1);
  expect(runner.run).toHaveBeenCalledWith("trufflehog", [
    "filesystem",
    "--json",
    "--no-update",
    "--no-verification",
    "--no-color",
    `--config=${RULE_FILE}`,
    `${dir}/config.yaml`,
    `${dir}/deploy/app.yaml`,
  ]);
});

test("each secret scan uses the same rules: a missing rule file fails the token scan before trufflehog starts", async () => {
  const runner = trufflehog({ stdout: "" });
  vi.mocked(secretRuleFile).mockImplementationOnce(() => {
    throw new Error(
      "The secret scan has no rule file at /repo/tools/image-secret-scan/rules.yaml, so nothing is scanned.",
    );
  });
  expect(
    await errorOf(
      plaintextFailures(tree({ "config.yaml": LITERAL }), { runner, dir }),
    ),
  ).toBe(
    "The secret scan has no rule file at /repo/tools/image-secret-scan/rules.yaml, so nothing is scanned.",
  );
  expect(runner.run).not.toHaveBeenCalled();
});

test("an app with a literal token, a private key and a SOPS document fails, naming each file and line, and no value", async () => {
  const documents: Record<string, Finding[]> = {
    "certs/app.key": [{ path: "certs/app.key", line: 1, rule: "private-key" }],
    "config/secrets.sops.yaml": [
      {
        path: "config/secrets.sops.yaml",
        line: 2,
        rule: "sops-encrypted-value",
      },
      { path: "config/secrets.sops.yaml", line: 3, rule: "sops-document" },
      {
        path: "config/secrets.sops.yaml",
        line: 6,
        rule: "sops-encrypted-value",
      },
    ],
  };
  vi.mocked(detectDocument).mockImplementation((path) => documents[path] ?? []);
  const runner = trufflehog({
    stdout: `${finding(`${dir}/config.yaml`, 2, "Stripe")}\n`,
  });
  const report = await plaintextFailures(
    tree({
      "config.yaml": LITERAL,
      "certs/app.key": `${PEM}\n`,
      "config/secrets.sops.yaml": SOPS,
    }),
    { runner, dir },
  );
  expect(report).toEqual([
    "certs/app.key:1: private-key",
    "config.yaml:2: plaintext-secret:Stripe",
    "config/secrets.sops.yaml:2: sops-encrypted-value",
    "config/secrets.sops.yaml:3: sops-document",
    "config/secrets.sops.yaml:6: sops-encrypted-value",
  ]);
  expect(JSON.stringify(report)).not.toContain(TOKEN);
});

test("an app with only secret names and secretKeyRef references passes", async () => {
  const runner = trufflehog({ stdout: "" });
  const report = await plaintextFailures(
    tree({ "deploy/app.yaml": REFERENCES, "README.md": "# leads\n" }),
    { runner, dir },
  );
  expect(report).toEqual([]);
});

test("an app with no tracked files runs no scanner and reports nothing", async () => {
  const runner = trufflehog({ stdout: "" });
  expect(await plaintextFailures(tree({}), { runner, dir })).toEqual([]);
  expect(runner.run).not.toHaveBeenCalled();
  expect(detectDocument).not.toHaveBeenCalled();
});

test("a missing trufflehog names the pinned version and how to install it, with no value", async () => {
  const runner = trufflehog(new Error("spawn trufflehog ENOENT"));
  expect(
    await errorOf(
      plaintextFailures(tree({ "config.yaml": LITERAL }), { runner, dir }),
    ),
  ).toBe(
    "plaintext scan needs trufflehog 3.99.7 on PATH, pinned in .mise.toml; install it and rerun: spawn trufflehog ENOENT",
  );
});

test("a trufflehog that exits non-zero fails the scan, naming its exit code and error", async () => {
  const runner = trufflehog(
    new CommandError("trufflehog", [], {
      stdout: "",
      stderr: "unknown flag",
      code: 2,
    }),
  );
  expect(
    await errorOf(
      plaintextFailures(tree({ "config.yaml": LITERAL }), { runner, dir }),
    ),
  ).toBe("plaintext scan: trufflehog 3.99.7 failed (exit 2): unknown flag");
});

test("a line of trufflehog output that is not a finding fails the scan rather than passing it", async () => {
  const runner = trufflehog({ stdout: "not json\n" });
  expect(
    await errorOf(
      plaintextFailures(tree({ "config.yaml": LITERAL }), { runner, dir }),
    ),
  ).toBe(
    "plaintext scan: trufflehog printed a line that is not JSON, so the scan cannot be trusted",
  );
});

test("a line of trufflehog output that is JSON but not an object fails the scan, naming no value", async () => {
  const runner = trufflehog({ stdout: "null\n" });
  expect(
    await errorOf(
      plaintextFailures(tree({ "config.yaml": LITERAL }), { runner, dir }),
    ),
  ).toBe(
    "plaintext scan: trufflehog reported a finding with no tracked file, line or detector name, so the scan cannot be trusted",
  );
});

test("a finding whose detector name is not a string fails the scan rather than naming a rule from it", async () => {
  const runner = trufflehog({
    stdout: `${JSON.stringify({
      SourceMetadata: {
        Data: { Filesystem: { file: `${dir}/config.yaml`, line: 2 } },
      },
      DetectorName: 7,
    })}\n`,
  });
  expect(
    await errorOf(
      plaintextFailures(tree({ "config.yaml": LITERAL }), { runner, dir }),
    ),
  ).toBe(
    "plaintext scan: trufflehog reported a finding with no tracked file, line or detector name, so the scan cannot be trusted",
  );
});
