import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PORTAL_DECISIONS = join(
  import.meta.dirname,
  "../../../../docs/domains/portal/decisions",
);
const SLUG =
  "argo-cd-owns-each-release-on-kore-nonprod-and-kore-prod-and-the-image-policy-moves-into-argo-cd.md";

function readDecision(): string {
  const file = readdirSync(PORTAL_DECISIONS).find((name) =>
    name.endsWith(`-${SLUG}`),
  );
  if (file === undefined) {
    throw new Error(
      `No portal decision ends in ${SLUG}. To fix: write the ADR with harness adr new --domain portal, then rerun this spec.`,
    );
  }
  return readFileSync(join(PORTAL_DECISIONS, file), "utf8");
}

const decision = readDecision();

describe("the Argo CD route decision", () => {
  it("names Argo CD as the owner of each release on kore-nonprod and kore-prod", () => {
    expect(decision).toMatch(
      /Argo CD owns each release on kore-nonprod and kore-prod/,
    );
  });

  it("keeps the fail-closed order with sync waves", () => {
    expect(decision).toMatch(/sync waves?/);
    expect(decision).toMatch(/fail-closed order/);
  });

  it("moves the image policy into Argo CD and keeps the image trust authority as the owner of trust", () => {
    expect(decision).toMatch(/moves into Argo CD/);
    expect(decision).toMatch(/image trust authority/);
  });

  it("lets digests reach git only through a digest pull request built from a complete lock set, merged by a judge on green", () => {
    expect(decision).toMatch(
      /Digests reach git only through a digest pull request/,
    );
    expect(decision).toMatch(/complete lock set/);
    expect(decision).toMatch(/judge merges it on green/);
  });

  it("turns the flag on in nonprod only after a recorded nonprod proof, and prod after that", () => {
    expect(decision).toMatch(/argocd-core-sync-waves/);
    expect(decision).toMatch(/recorded nonprod proof/);
    expect(decision).toMatch(/Prod follows/);
  });

  it("names the way back as the flag off and a git revert of the digest pull request", () => {
    expect(decision).toMatch(/way back/);
    expect(decision).toMatch(/flag off/);
    expect(decision).toMatch(/git revert of the digest pull request/);
  });

  it("names each Application's source by kind, git or an OCI artifact, and defers the kind to the delivery source record", () => {
    expect(decision).toMatch(/Source of each Application/);
    expect(decision).toMatch(/public repository is the source of intent/);
    expect(decision).toMatch(/git or an OCI artifact/);
    expect(decision).toMatch(/record on the delivery source of each release/);
    expect(decision).not.toMatch(/private shadow repository/);
  });

  it("sends each prod-path pull request to owner-main with its render diff before merge", () => {
    expect(decision).toMatch(/owner-main/);
    expect(decision).toMatch(/render diff/);
  });

  it("names other decisions by title, not by number", () => {
    expect(decision.replace(/^# ADR \d{4}: /m, "")).not.toMatch(/ADR \d{4}/);
    expect(decision).not.toMatch(/(^|\s)#\d+/m);
  });
});
