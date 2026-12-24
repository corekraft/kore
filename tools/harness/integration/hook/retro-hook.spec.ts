import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fixtures } from "./retro-scan-support.js";
import { removeTemps, repoRoot, retro, temp } from "./retro-hook-support.js";

afterEach(removeTemps);

const withoutPeak = (out: string) => {
  const report = JSON.parse(out) as Record<string, unknown>;
  expect(report.peakRssMb).toBeGreaterThan(0);
  delete report.peakRssMb;
  return `${JSON.stringify(report, null, 2)}\n`;
};

describe("hook retro-scan", () => {
  it("prints exactly the report the .mjs printed on the fixtures, with and without --since, and the scan's peak memory", async () => {
    const root = repoRoot();
    const expected = (name: string) =>
      readFileSync(`${fixtures}${name}`, "utf8");
    expect(withoutPeak((await retro(root, ["--dir", fixtures])).out)).toBe(
      expected("expected-all.json"),
    );
    expect(
      withoutPeak(
        (await retro(root, ["--dir", fixtures, "--since", "2026-11-01"])).out,
      ),
    ).toBe(expected("expected-since.json"));
  });

  it("scans a directory and prints JSON without user text", async () => {
    const result = await retro(repoRoot(), ["--dir", fixtures]);
    expect(result).toMatchObject({ code: 0, err: "" });
    const report = JSON.parse(result.out) as {
      since: unknown;
      sessions: { count: number };
      skills: { unused: string[] };
      rules: { audit: { rule: string }[] };
    };
    expect(report.sessions.count).toBe(3);
    expect(report.since).toBeNull();
    expect(report.skills.unused).toEqual(["alpha-skill"]);
    expect(report.rules.audit.map((r) => r.rule)).toEqual([
      "factory-budget",
      "image-digest",
      "judge-charter-review",
      "judge-loop-challenge",
      "judge-upstream-gate",
      "sample-audit",
      "unquoted-glob",
    ]);
    expect(result.out).not.toMatch(
      /push to the remote|widget tag|shared stash/,
    );
    expect(result.out.endsWith("}\n")).toBe(true);
  });

  it("applies --since to a directory", async () => {
    const result = await retro(repoRoot(), [
      "--dir",
      fixtures,
      "--since",
      "2026-11-01",
    ]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out)).toMatchObject({
      since: "2026-11-01",
      sessions: { count: 2 },
    });
  });
});

describe("hook retro-scan usage", () => {
  it("accepts a UTC timestamp for --since and reports it back as given", async () => {
    const result = await retro(repoRoot(), [
      "--dir",
      fixtures,
      "--since",
      "2026-11-01T00:00:00Z",
    ]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out)).toMatchObject({
      since: "2026-11-01T00:00:00Z",
      sessions: { count: 2 },
    });
  });

  it("exits 2 naming the plan line for a malformed marker, instead of failing open with no report", async () => {
    const root = repoRoot({ marker: "2026-11-12 18:00:00Z" });
    const home = temp();
    const dir = join(
      home,
      ".claude",
      "projects",
      root.replace(/[^a-zA-Z0-9]/g, "-"),
    );
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "new.jsonl"),
      `${JSON.stringify({ type: "user", timestamp: "2026-11-13T00:00:00.000Z" })}\n`,
    );
    const result = await retro(root, [], home);
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).toBe(
      'infra/plans/3-plan.md:1: "2026-11-12 18:00:00Z" is not a retrospective marker; write a date (YYYY-MM-DD) or a UTC timestamp with date -u +%Y-%m-%dT%H:%M:%SZ\n',
    );
  });
});

describe("hook retro-scan rejected input", () => {
  it("rejects a timestamp that is not a real instant, with usage and exit 2", async () => {
    const result = await retro(repoRoot(), [
      "--dir",
      fixtures,
      "--since",
      "2026-02-30T00:00:00Z",
    ]);
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).toMatch(/Usage: harness hook retro-scan/);
  });

  it("rejects a date that is not a real day, with usage and exit 2", async () => {
    const result = await retro(repoRoot(), [
      "--dir",
      fixtures,
      "--since",
      "2026-02-30",
    ]);
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).toMatch(/Usage: harness hook retro-scan/);
  });

  it("states both --since forms in the usage text", async () => {
    const result = await retro(repoRoot(), ["--since", "yesterday"]);
    expect(result.err).toBe(
      "Usage: harness hook retro-scan [--dir <transcripts>] [--since YYYY-MM-DD|YYYY-MM-DDTHH:MM:SSZ] [--evidence]\n--since keeps sessions active at or after local midnight of that date, or at or after that UTC instant, like the session-start count.\n--evidence adds guardEvidence (the session, transcript line and excerpt of each guard block) and overriddenEvidence (the same, with the command excerpt and the unquoted glob the guard named, for each overridden audit warning), capped per rule. The default report leaves them out. The report also counts bareCommands: the bare gh comments and bare pane sends (send-text, send-keys) each role session made with Bash, per session and per role, the role read from the ledger's launch of its name. The main session, whose first message is no spawn brief, is left out. The report also has mainSession: the main session's foreground poll minutes, pane-result reads, and signed and raw sends. With the main-session-figures flag on in the local overlay, a scan of the repository's own transcripts (not --dir) records one retro.main-session ledger event. The report also lists the agents with no launch in the ledger or in-process Agent call (agents; pane launches under launched, in-process Agent calls counted per agent under inProcess) and a ready command for each finding (proposals): an idea for an unused skill or agent, needing 14 days of ledger or 100 sessions (retro in .claude/harness.json sets each), and a guardrail request for a promotable audit rule. The scan runs none of them. With secret-output-check on in the local overlay, the report also has secrets (the file, line and detector of each secret the scan flags, never its value; the action is to remove the value from the file, and to rotate it if it is live) and secretFaults (each transcript whose secret scan failed: its findings are missing, and the session still counts, except that a transcript that could not be read leaves its session out of the counts, figures and list; each entry names the action to take). A transcript in secrets or secretFaults that the scan read keeps its counts, but its guard and override excerpts, globs and failure errors read as a note. With the flag off, the report has neither field.\n",
    );
  });

  it("rejects a malformed --since with usage and exit 2", async () => {
    const result = await retro(repoRoot(), ["--since", "yesterday"]);
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).toMatch(/Usage: harness hook retro-scan/);
  });

  it("exits 1, not 2, for an unknown flag, so a typo never blocks a session", async () => {
    const result = await retro(repoRoot(), ["--bogus"]);
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toMatch(/Unknown flag "--bogus"/);
  });

  it("names the directory it cannot read and exits 2", async () => {
    const result = await retro(repoRoot(), ["--dir", "/nonexistent-kore-dir"]);
    expect(result.code).toBe(2);
    expect(result.err).toMatch(
      /Cannot read transcripts in \/nonexistent-kore-dir\. Pass --dir/,
    );
  });

  it("exits 2 when the repository has no transcripts", async () => {
    const result = await retro(repoRoot(), []);
    expect(result.code).toBe(2);
    expect(result.err).toMatch(/No transcripts found for this repository/);
  });
});

describe("hook retro-scan defaults", () => {
  it("scans the repository's transcripts since the last retrospective by default", async () => {
    const root = repoRoot({ marker: "2026-11-01" });
    const home = temp();
    const dir = join(
      home,
      ".claude",
      "projects",
      root.replace(/[^a-zA-Z0-9]/g, "-"),
    );
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "new.jsonl"),
      `${JSON.stringify({ type: "user", timestamp: "2026-11-02T00:00:00.000Z" })}\n`,
    );
    writeFileSync(
      join(dir, "old.jsonl"),
      `${JSON.stringify({ type: "user", timestamp: "2026-10-02T00:00:00.000Z" })}\n`,
    );
    const result = await retro(root, [], home);
    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    const report = JSON.parse(result.out) as {
      since: string;
      sessions: { list: { id: string }[] };
    };
    expect(report.since).toBe("2026-11-01");
    expect(report.sessions.list.map((s) => s.id)).toEqual(["new"]);
  });
});

describe("hook retro-scan warnings and faults", () => {
  it("says so on stderr when there is no marker or no skills directory, and still reports", async () => {
    const root = repoRoot({ skills: false });
    const home = temp();
    const dir = join(
      home,
      ".claude",
      "projects",
      root.replace(/[^a-zA-Z0-9]/g, "-"),
    );
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "s.jsonl"), "{}\n");
    const result = await retro(root, [], home);
    expect(result.code).toBe(0);
    expect(result.err).toBe(
      "No skills/ directory found; skills.unused will be empty.\n" +
        "No `Last retrospective:` date found; scanning all sessions. Pass --since to narrow.\n",
    );
    expect(JSON.parse(result.out)).toMatchObject({
      since: null,
      skills: { unused: [] },
    });
  });

  it("names the fix when the guardrail inventory is missing, and fails open without --strict", async () => {
    const result = await retro(repoRoot({ guard: false }), ["--dir", fixtures]);
    expect(result.code).toBe(0);
    expect(result.out).toBe("");
    expect(result.err).toMatch(
      /failed open: \.claude\/guardrails\.yaml is missing.*Restore it from git/,
    );
    expect(result.err).not.toMatch(/unexpected/);
  });

  it("exits 1 instead of failing open under --strict", async () => {
    const result = await retro(repoRoot({ guard: false }), [
      "--dir",
      fixtures,
      "--strict",
    ]);
    expect(result.code).toBe(1);
    expect(result.err).toMatch(
      /\[hook:retro-scan\] failed: \.claude\/guardrails\.yaml is missing/,
    );
  });
});
