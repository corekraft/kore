import { describe, expect, it } from "vitest";
import { fieldOf } from "./uptime-publish.js";

const OBSERVED_AT = "2026-12-17T10:00:30.000Z";

function recordOf(minute: string, failed = false): string {
  const ok = { ok: true, status: 200 };
  const bad = { ok: false, status: null, error: "timeout" };
  return JSON.stringify({
    minute,
    results: {
      page: failed ? bad : ok,
      tileWrite: ok,
      tileRead: ok,
      stream: ok,
    },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
}

function upField(state: string, lastRecord: string | null) {
  return {
    ok: true,
    environment: "nonprod",
    field: {
      state,
      lastRecord,
      strip: [],
      worstDay: null,
      deploys: null,
      asOf: OBSERVED_AT,
    },
  };
}

describe("fieldOf builds the uptime field of one environment", () => {
  it("builds an up field from the newest record", () => {
    const outcome = fieldOf(
      "nonprod",
      [recordOf("2026-12-17T09:58Z"), recordOf("2026-12-17T10:00Z")],
      OBSERVED_AT,
    );

    expect(outcome).toEqual(upField("up", "2026-12-17T10:00:00Z"));
  });

  it("builds a down field when the newest record has a failed call", () => {
    const outcome = fieldOf(
      "nonprod",
      [recordOf("2026-12-17T10:00Z", true)],
      OBSERVED_AT,
    );

    expect(outcome).toEqual(upField("down", "2026-12-17T10:00:00Z"));
  });

  it("builds a not-measured field when the day is missing", () => {
    const outcome = fieldOf("nonprod", undefined, OBSERVED_AT);

    expect(outcome).toEqual(upField("not-measured", null));
  });

  it("refuses an environment name that is not lowercase letters, digits and hyphens", () => {
    const outcome = fieldOf(
      "Non Prod",
      [recordOf("2026-12-17T10:00Z")],
      OBSERVED_AT,
    );

    expect(outcome).toEqual({
      ok: false,
      stderr: [
        "$.services[0].uptime.<key 1> does not match ^(?![a-z0-9-]*[0-9a-f]{20})[a-z][a-z0-9-]{0,39}$.\n",
      ],
    });
  });
});
