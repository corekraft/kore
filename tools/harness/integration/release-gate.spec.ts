import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const release = readFileSync(
  join(repo, ".github/workflows/release.yaml"),
  "utf8",
);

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

const mainGate =
  "github.ref == 'refs/heads/main' && github.event_name != 'schedule'";

it("makes the release-please job, which creates the tag, wait for the integration job", () => {
  expect(jobKey("release-please", "needs")).toBe("integration");
});

it("runs the integration job on main pushes only, never on a schedule, so a push to main runs the tier", () => {
  expect(jobKey("integration", "if")).toBe(mainGate);
});

it("runs the whole integration tier in the integration job with read-only permissions", () => {
  const block = jobBlock("integration");

  expect(block).toMatch(/^        run: mise run test-integration$/m);
  expect(block).toMatch(/^      contents: read$/m);
  expect(block).not.toMatch(/: write$/m);
});

it("keeps release-please from running after a red integration job, never with always()", () => {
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

it("signs a tag only after the secrets API image build, with that one need written as one string, and never waits for the integration job", () => {
  expect(jobKey("release", "needs")).toBe("build-secrets-api-image");
  expect(jobKey("release", "if")).toBe("github.ref_type == 'tag'");
});
