import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

describe("the sign-in test user sweeper: what it removes", () => {});

describe("the sign-in test user sweeper: who it is", () => {
  it("runs as its own service account, not the proof Job's", () => {
    const sweeper = read("templates/sweeper.yaml");
    expect(sweeper).toMatch(/serviceAccountName: signin-test-sweeper/);
    expect(sweeper).not.toMatch(/serviceAccountName: signin-test-job/);
  });

  it("runs an approved kubectl image pinned by digest", () => {
    expect(read("templates/sweeper.yaml")).toMatch(
      /image: \{\{ \.Values\.kubectlImage \| quote \}\}/,
    );
    expect(read("values.yaml")).toMatch(
      /^kubectlImage: cgr\.dev\/chainguard\/kubectl@sha256:[0-9a-f]{64}$/m,
    );
  });

  it("runs on a schedule, with at most one run at a time", () => {
    const sweeper = read("templates/sweeper.yaml");
    expect(sweeper).toMatch(/kind: CronJob/);
    expect(sweeper).toMatch(/concurrencyPolicy: Forbid/);
  });
});

describe("the sign-in test user sweeper: what it reads", () => {
  it("reads no Secret: it lists Users and deletes the one Secret by name", () => {
    const sweeper = read("templates/sweeper.yaml");
    expect(sweeper).not.toMatch(/get secret/);
    expect(sweeper).not.toMatch(/get\s+secrets?\b/);
    expect(sweeper).not.toMatch(/-o\s*(yaml|json)\b/);
  });
});
