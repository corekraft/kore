import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const release = readFileSync(
  join(repo, ".github/workflows/release.yaml"),
  "utf8",
);
const SCRIPT = ".github/scripts/wait-release-gate.sh";

function jobBlock(name: string): string {
  const lines = release.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  expect(start, `release.yaml has a job named ${name}`).toBeGreaterThanOrEqual(
    0,
  );
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => /^  \S/.test(line));
  const body = next === -1 ? rest : rest.slice(0, next);
  return [lines[start], ...body].join("\n");
}

function jobKey(name: string, key: string): string | undefined {
  return new RegExp(`^    ${key}: (.+)$`, "m").exec(jobBlock(name))?.[1];
}

function jobEnv(name: string): Record<string, string> {
  const match = /^    env:\n((?:      .+\n)+)/m.exec(jobBlock(name));
  expect(match, `${name} has an env block`).not.toBeNull();
  return Object.fromEntries(
    (match?.[1] ?? "")
      .trimEnd()
      .split("\n")
      .map((line) => {
        const [key, ...rest] = line.trim().split(": ");
        return [key, rest.join(": ")];
      }),
  );
}

const mainGate =
  "github.ref == 'refs/heads/main' && github.event_name != 'schedule'";

it("has no old integration job, because a push to main runs each integration tier once in integration.yml", () => {
  expect(release.split("\n")).not.toContain("  integration:");
});

it("makes the release-please job, which creates the tag, wait for the release-gate job", () => {
  expect(jobKey("release-please", "needs")).toBe("release-gate");
});

it("runs the release gate on main pushes only, never on a schedule", () => {
  expect(jobKey("release-gate", "if")).toBe(mainGate);
});

it("lets the release gate wait for up to 55 minutes on a push run", () => {
  expect(jobKey("release-gate", "timeout-minutes")).toBe("55");
});

it("lets one release gate wait at a time, and keeps only the newest commit behind it, so waiting gates never fill the job limit", () => {
  const block = /^    concurrency:\n((?: {6}.+\n)+)/m.exec(
    jobBlock("release-gate"),
  );

  expect(block?.[1]).toBe(
    "      group: release-gate\n      cancel-in-progress: false\n",
  );
});

it("gives the release gate only the contents, actions and pull request read scopes", () => {
  const block = jobBlock("release-gate");

  expect(block).toMatch(
    /^    permissions:\n      contents: read\n      actions: read\n      pull-requests: read$/m,
  );
  expect(block).not.toMatch(/: write$/m);
});

it("runs the release gate with the job token, repository and commit, and no secret", () => {
  expect(jobEnv("release-gate")).toEqual({
    GH_TOKEN: "${{ github.token }}",
    GH_REPO: "${{ github.repository }}",
    SHA: "${{ github.sha }}",
  });
  expect(jobBlock("release-gate")).not.toContain("secrets.");
});

it("checks out the repository before it runs the wait script", () => {
  const block = jobBlock("release-gate");
  const checkout = block.indexOf("- uses: actions/checkout@");
  const script = block.indexOf(`run: bash ${SCRIPT}`);

  expect(checkout).toBeGreaterThanOrEqual(0);
  expect(block).toMatch(/^      - uses: actions\/checkout@[0-9a-f]{40}$/m);
  expect(block).toMatch(
    /^        run: bash \.github\/scripts\/wait-release-gate\.sh$/m,
  );
  expect(script).toBeGreaterThan(checkout);
});

it("keeps release-please from running after a red release gate, never with always()", () => {
  const gate = jobKey("release-please", "if");

  expect(gate).toBe(mainGate);
  expect(gate).not.toContain("always()");
});

it("leaves a green main releasing as before: release-please keeps its main gate, and dispatch still follows it", () => {
  expect(jobKey("dispatch", "needs")).toBe("release-please");
  expect(jobKey("dispatch", "if")).toBe(
    "${{ !cancelled() && needs.release-please.outputs.release_created == 'true' }}",
  );
});

it("keeps the tag-run signing jobs off the release gate, since no tag run starts it", () => {
  expect(jobKey("release", "needs")).toBeUndefined();
  expect(jobKey("release", "if")).toBe("github.ref_type == 'tag'");
});
