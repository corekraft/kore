import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { testHarness } from "../../src/testing/index.js";
import {
  ProcessRunner,
  nodeFileSystem,
  type FileSystem,
  type Runner,
} from "../../src/runtime/index.js";
import { removeTemps, repoRoot, temp } from "./retro-hook-support.js";

afterEach(removeTemps);

const SECRET_OUTPUT_FLAG = "secret-output-check";

const PLANTED = ["ghp", "Qx7Lm2Pz9Rt4Vb8Nc1Dk6Hj3Wf5Ys0Ga2Ue9Iw"].join("_");
const STAMP = "2026-11-03T00:00:00.000Z";

function writeLocalOverlay(root: string, features: Record<string, boolean>) {
  const dir = join(root, "infra", "environments", "local");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "environment.yaml"),
    JSON.stringify({ name: "local", features }),
  );
}

function plantedTranscript(): { dir: string; file: string } {
  const dir = join(temp(), "transcripts");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "charlie.jsonl");
  writeFileSync(
    file,
    [
      JSON.stringify({ type: "user", timestamp: STAMP, message: "check it" }),
      JSON.stringify({
        type: "user",
        timestamp: STAMP,
        message: { content: `token=${PLANTED}` },
      }),
      "",
    ].join("\n"),
  );
  return { dir, file };
}

function writeTranscript(
  dir: string,
  name: string,
  stamp: string,
  content: string,
): string {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(
    file,
    [
      JSON.stringify({ type: "user", timestamp: stamp, message: "check it" }),
      JSON.stringify({ type: "user", timestamp: stamp, message: { content } }),
      "",
    ].join("\n"),
  );
  return file;
}

async function retroWithScanner(
  root: string,
  args: string[],
  fs: FileSystem = nodeFileSystem,
  runner: Runner = new ProcessRunner(),
) {
  const h = testHarness({ env: { HOME: temp() } });
  h.deps.fs = fs;
  h.deps.root = () => Promise.resolve(root);
  h.deps.runner = runner;
  h.deps.stdin = () => Promise.reject(new Error("stdin must not be read"));
  const code = await run(["hook", "retro-scan", ...args], h.deps);
  return { code, out: h.out(), err: h.err() };
}

describe("hook retro-scan with secret-output-check on", () => {
  it("reports a planted secret in a transcript by file and line, and never its value", async () => {
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: true });
    const { dir, file } = plantedTranscript();

    const result = await retroWithScanner(root, ["--dir", dir]);

    expect(result).toMatchObject({ code: 0 });
    expect(JSON.parse(result.out).secrets).toEqual([
      { file, line: 2, detector: expect.any(String) },
    ]);
    expect(result.out).not.toContain(PLANTED);
    expect(result.err).not.toContain(PLANTED);
  });
});

describe("hook retro-scan with secret-output-check off", () => {
  it("adds no secrets list to the report while the flag is off", async () => {
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: false });
    const { dir } = plantedTranscript();

    const result = await retroWithScanner(root, ["--dir", dir]);

    expect(result).toMatchObject({ code: 0 });
    expect(JSON.parse(result.out)).not.toHaveProperty("secrets");
  });
});

describe("hook retro-scan: a transcript that cannot be read", () => {
  it("returns the report, names the lost session in secretFaults, and leaves the other counts as a run without it", async () => {
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: true });
    const dir = join(temp(), "transcripts");
    writeTranscript(dir, "alpha.jsonl", STAMP, "no secret here");
    const lost = writeTranscript(dir, "lost.jsonl", STAMP, "no secret here");
    const alone = join(temp(), "alone");
    writeTranscript(alone, "alpha.jsonl", STAMP, "no secret here");
    const enoent: FileSystem = {
      ...nodeFileSystem,
      readFile: (path) =>
        path === lost
          ? Promise.reject(
              Object.assign(new Error(`ENOENT: no such file, open '${path}'`), {
                code: "ENOENT",
              }),
            )
          : nodeFileSystem.readFile(path),
    };

    const withLost = await retroWithScanner(root, ["--dir", dir], enoent);
    const without = await retroWithScanner(root, ["--dir", alone]);

    expect(withLost).toMatchObject({ code: 0 });
    const report = JSON.parse(withLost.out);
    expect(report.secretFaults).toEqual([
      expect.stringContaining(
        "The findings and the figures of session lost are missing",
      ),
    ]);
    expect(report.sessions).toEqual(JSON.parse(without.out).sessions);
    expect(report.guards).toEqual(JSON.parse(without.out).guards);
  });
});

describe("hook retro-scan: the window decides which transcripts are scanned", () => {
  it("scans and reports only the transcripts that the --since window keeps", async () => {
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: true });
    const dir = join(temp(), "transcripts");
    writeTranscript(
      dir,
      "old.jsonl",
      "2026-11-01T00:00:00.000Z",
      `token=${PLANTED}`,
    );
    const recent = writeTranscript(
      dir,
      "recent.jsonl",
      "2026-11-03T10:00:00.000Z",
      `token=${PLANTED}`,
    );

    const result = await retroWithScanner(root, [
      "--dir",
      dir,
      "--since",
      "2026-11-03T09:00:00Z",
    ]);

    expect(result).toMatchObject({ code: 0 });
    expect(JSON.parse(result.out).secrets).toEqual([
      { file: recent, line: 2, detector: expect.any(String) },
    ]);
  });
});

const GUARD_RULE = "role-worktree";
const SCAN_BREAKS = "scan-breaks-here";

const secretLine = (): string =>
  JSON.stringify({
    type: "user",
    timestamp: STAMP,
    message: { content: `token=${PLANTED}` },
  });

const toolUse = (id: string): string =>
  JSON.stringify({
    type: "assistant",
    timestamp: STAMP,
    message: { content: [{ type: "tool_use", id, name: "Bash", input: {} }] },
  });

const toolError = (id: string, content: string): string =>
  JSON.stringify({
    type: "user",
    timestamp: STAMP,
    message: {
      content: [
        { type: "tool_result", tool_use_id: id, is_error: true, content },
      ],
    },
  });

const guardBlockLines = (id: string, marker: string): string[] => [
  toolUse(id),
  toolError(
    id,
    `PreToolUse:Bash hook error: [node guard.ts]: [guard:${GUARD_RULE}] synthetic block ${marker}.`,
  ),
];

const failureLines = (id: string, marker: string): string[] => [
  toolUse(id),
  toolError(id, `Exit code 2\nfatal: synthetic failure ${marker}`),
];

function writeLines(dir: string, name: string, lines: string[]): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), `${lines.join("\n")}\n`);
}

function scannerFailingOn(marker: string): Runner {
  const real = new ProcessRunner();
  return {
    run: (command, args, options) =>
      options?.input?.includes(marker)
        ? Promise.resolve({
            code: 2,
            stdout: "",
            stderr: "stub scanner failure",
          })
        : real.run(command, args, options),
  };
}

const failureCounts = (report: { failures: { count: number }[] }) =>
  report.failures.map(({ count }) => count);

describe("hook retro-scan with secret-output-check on: a transcript the secret scan flags", () => {
  it("leaves its guard excerpt and its failure error out of the report, and keeps its counts", async () => {
    const dir = join(temp(), "transcripts");
    writeLines(dir, "charlie.jsonl", [
      secretLine(),
      ...guardBlockLines("g1", "charlie-only"),
      ...failureLines("f1", "charlie-only"),
    ]);
    writeLines(dir, "alpha.jsonl", [
      ...guardBlockLines("g2", "alpha-only"),
      ...failureLines("f2", "alpha-only"),
    ]);
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: true });
    const off = repoRoot();
    writeLocalOverlay(off, { [SECRET_OUTPUT_FLAG]: false });

    const result = await retroWithScanner(root, ["--dir", dir, "--evidence"]);
    const plain = await retroWithScanner(off, ["--dir", dir, "--evidence"]);

    expect(result).toMatchObject({ code: 0 });
    expect(result.out).not.toContain("charlie-only");
    expect(result.out).not.toContain(PLANTED);
    const report = JSON.parse(result.out);
    const before = JSON.parse(plain.out);
    expect(report.guards).toEqual(before.guards);
    expect(report.sessions).toEqual(before.sessions);
    expect(failureCounts(report)).toEqual(failureCounts(before));
    expect(report.guardEvidence["role-worktree"]).toContainEqual(
      expect.objectContaining({ session: "charlie", line: 3 }),
    );
    expect(report.guardEvidence["role-worktree"]).toContainEqual({
      session: "alpha",
      line: 2,
      excerpt:
        "PreToolUse:Bash hook error: [node guard.ts]: [guard:role-worktree] synthetic block alpha-only.",
    });
  });
});

describe("hook retro-scan with secret-output-check on: a transcript whose secret scan fails", () => {
  it("leaves its guard excerpt and its failure error out of the report, names it in secretFaults, and keeps it counted", async () => {
    const dir = join(temp(), "transcripts");
    writeLines(dir, "delta.jsonl", [
      JSON.stringify({
        type: "user",
        timestamp: STAMP,
        message: { content: SCAN_BREAKS },
      }),
      ...guardBlockLines("g3", "delta-only"),
      ...failureLines("f3", "delta-only"),
    ]);
    writeLines(dir, "alpha.jsonl", guardBlockLines("g2", "alpha-only"));
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: true });

    const result = await retroWithScanner(
      root,
      ["--dir", dir, "--evidence"],
      nodeFileSystem,
      scannerFailingOn(SCAN_BREAKS),
    );

    expect(result).toMatchObject({ code: 0 });
    expect(result.out).not.toContain("delta-only");
    const report = JSON.parse(result.out);
    expect(report.secretFaults).toEqual([
      expect.stringContaining("The secret scan of session delta failed"),
    ]);
    expect(report.sessions.count).toBe(2);
    expect(report.guards["role-worktree"].blocks).toBe(2);
    expect(report.guardEvidence["role-worktree"]).toContainEqual(
      expect.objectContaining({ session: "delta" }),
    );
  });
});

describe("hook retro-scan --evidence with secret-output-check off: excerpts are printed as before", () => {
  it("prints a transcript's guard excerpt and failure error while the flag is off", async () => {
    const dir = join(temp(), "transcripts");
    writeLines(dir, "charlie.jsonl", [
      secretLine(),
      ...guardBlockLines("g1", "charlie-only"),
      ...failureLines("f1", "charlie-only"),
    ]);
    const root = repoRoot();
    writeLocalOverlay(root, { [SECRET_OUTPUT_FLAG]: false });

    const result = await retroWithScanner(root, ["--dir", dir, "--evidence"]);

    expect(result.out).toContain("charlie-only");
    expect(JSON.parse(result.out)).not.toHaveProperty("secrets");
  });
});
