import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";

// The route and verdict events name the challenger's session and the digest of the brief the verdict was
// given on, so a rerun of decision post verdict finds the route it already recorded (#2254).

const stamp = { source: "claude", occurredAt: "2026-11-29T10:00:00.000Z" };
const DIGEST = "b".repeat(64);
const VERDICT = {
  ...stamp,
  kind: "decision.verdict",
  number: 2241,
  door: "one-way",
  escalates: false,
  outsideProduct: false,
  role: "challenger",
  session: "challenge-2241",
  writerModel: "claude-haiku-5-5",
};
const ROUTE = {
  ...stamp,
  kind: "decision.route-checked",
  number: 2241,
  checkDoor: "two-way",
  challengerDoor: "one-way",
  session: "challenge-2241",
  digest: DIGEST,
};

describe("the decision.route-checked event's session and digest", () => {
  it("records the challenger's session and the digest its verdict was given on", () => {
    expect(parseEvent(ROUTE, "input").ok).toBe(true);
  });

  it("refuses a route-check with no session, since a rerun could not tell which challenger it routed", () => {
    const { session: _session, ...noSession } = ROUTE;

    expect(parseEvent(noSession, "input")).toMatchObject({
      ok: false,
      field: "session",
    });
  });

  it("refuses a route-check with no digest, since a rerun could not tell which verdict it routed", () => {
    const { digest: _digest, ...noDigest } = ROUTE;

    expect(parseEvent(noDigest, "input")).toMatchObject({
      ok: false,
      field: "digest",
    });
  });
});

describe("the decision.verdict event's digest", () => {
  it("records the digest the verdict was given on", () => {
    expect(parseEvent({ ...VERDICT, digest: DIGEST }, "input").ok).toBe(true);
  });

  it("reads a verdict from before it carried a digest, so an older ledger still reads", () => {
    expect(parseEvent(VERDICT, "input").ok).toBe(true);
  });

  it("refuses a digest that is not a SHA-256 hex digest", () => {
    expect(
      parseEvent({ ...VERDICT, digest: "not-a-digest" }, "input"),
    ).toMatchObject({ ok: false, field: "digest" });
  });
});
