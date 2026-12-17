import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PLATFORM_RELEASES_DECISIONS = join(
  import.meta.dirname,
  "../../../../docs/domains/platform-releases/decisions",
);
const SLUG = "the-delivery-source-of-each-release.md";

function readDecision(): string {
  const file = readdirSync(PLATFORM_RELEASES_DECISIONS).find((name) =>
    name.endsWith(`-${SLUG}`),
  );
  if (file === undefined) {
    throw new Error(
      `No platform-releases decision ends in ${SLUG}. To fix: write the ADR under docs/domains/platform-releases/decisions with number 0296, then rerun this spec.`,
    );
  }
  return readFileSync(join(PLATFORM_RELEASES_DECISIONS, file), "utf8");
}

const decision = readDecision();

describe("the delivery source decision", () => {
  it("decides that the composing API renders, signs and pushes each release as an OCI artifact", () => {
    expect(decision).toMatch(/composing API renders each release/);
    expect(decision).toMatch(/pushes it as an OCI artifact to `oci-registry`/);
    expect(decision).toMatch(/in-cluster registry/);
  });

  it("lets only the composing API identity push, and gives Argo CD a read identity that cannot write", () => {
    expect(decision).toMatch(/Only the composing API identity may push/);
    expect(decision).toMatch(/kore-push/);
    expect(decision).toMatch(/read identity cannot write/);
  });

  it("states GHCR as a fallback for a hard blocker only, and sends that question back to owner-main first", () => {
    expect(decision).toMatch(/## Fallback/);
    expect(decision).toMatch(/hard blocker/);
    expect(decision).toMatch(/ask owner-main first/);
  });

  it("syncs by digest, and checks the signature before the digest reaches git so a bad signature stops the delivery", () => {
    expect(decision).toMatch(/Argo CD syncs the artifact by digest/);
    expect(decision).toMatch(/signature check runs before sync/);
    expect(decision).toMatch(/stops the delivery/);
    expect(decision).toMatch(/Retention/);
    expect(decision).toMatch(/The way back/);
  });

  it("cites the Argo CD v3.6.1 documents for plain manifests from an OCI source", () => {
    expect(decision).toMatch(/v3\.6\.1/);
    expect(decision).toMatch(
      /argo-cd\.readthedocs\.io\/en\/release-3\.6\/user-guide\/oci\//,
    );
    expect(decision).toMatch(/plain manifests/);
  });

  it("names the four routes and says why the three not chosen were not chosen", () => {
    expect(decision).toMatch(/thin private git repository/);
    expect(decision).toMatch(/One private shadow repository/);
    expect(decision).toMatch(/Config Management Plugin/);
    expect(decision).toMatch(/Why the other routes were not chosen/);
  });

  it("keeps secrets as references and gives Argo CD a read-only pull credential through the secrets API route, never through git", () => {
    expect(decision).toMatch(/Secrets stay references/);
    expect(decision).toMatch(/read-only/);
    expect(decision).toMatch(/secrets API route/);
    expect(decision).toMatch(/Git never carries it/);
  });

  it("requires the artifact to name its public commit", () => {
    expect(decision).toMatch(/names its public commit/);
    expect(decision).toMatch(/org\.opencontainers\.image\.revision/);
  });

  it("holds the first push until owner-main accepts the record, and deploys nonprod first", () => {
    expect(decision).toMatch(/After the merge, nobody pushes an artifact/);
    expect(decision).toMatch(/Nonprod first/);
  });

  it("states the cost on the GitHub Free plan with the date of the check", () => {
    expect(decision).toMatch(/GitHub Free plan/);
    expect(decision).toMatch(/Checked on 2026-12-17/);
  });

  it("composes each environment from the same signed release, with prod taking the artifact that passed nonprod", () => {
    expect(decision).toMatch(
      /Each environment composes the same signed release/,
    );
    expect(decision).toMatch(/Only the environment values differ/);
    expect(decision).toMatch(
      /refuses an artifact whose digests differ from its signed release/,
    );
    expect(decision).toMatch(/passed nonprod/);
  });

  it("names other decisions by title, not by number", () => {
    expect(decision.replace(/^# ADR \d{4}: /m, "")).not.toMatch(/ADR \d{4}/);
    expect(decision).not.toMatch(/(^|\s)#\d+/m);
  });
});

describe("the acceptance of the delivery source decision", () => {
  it("is accepted by owner-main and keeps retention and the composing API input explicit", () => {
    expect(decision).toMatch(/status: accepted/);
    expect(decision).toMatch(/Accepted by owner-main on 2026-12-17/);
    expect(decision).toMatch(/at least 30 days[\s\S]*last 10 digests/);
    expect(decision).toMatch(/reads only git and the signed release/);
  });
});
