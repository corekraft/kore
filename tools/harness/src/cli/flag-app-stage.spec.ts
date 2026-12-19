import { describe, expect, it } from "vitest";
import { advanceCallOf, returnCallOf } from "./flag-app-stage.js";

const FLAG_ROUTE = "/apps/checkout/flags/new-cart";
const REASON = "stage 1 proof recorded in the cart check";

const ADVANCE_OPTIONS: Record<string, string> = {
  app: "checkout",
  flag: "new-cart",
  reason: REASON,
  "base-revision": "7",
};

const RETURN_OPTIONS: Record<string, string> = {
  ...ADVANCE_OPTIONS,
  "to-stage": "1",
};

function readOf(values: Record<string, string>) {
  return (key: string) => values[key];
}

function without(values: Record<string, string>, key: string) {
  const copy = { ...values };
  delete copy[key];
  return copy;
}

describe("advanceCallOf builds one POST to the advance route with its body", () => {
  it("posts the reason and base revision to the advance route when the call names no stage", () => {
    expect(advanceCallOf(readOf(ADVANCE_OPTIONS))).toEqual({
      route: { method: "POST", path: `${FLAG_ROUTE}/advance` },
      body: { reason: REASON, base_revision: 7 },
    });
  });

  it("adds to_stage to the body when the call names --to-stage as a whole number", () => {
    const call = advanceCallOf(readOf({ ...ADVANCE_OPTIONS, "to-stage": "2" }));
    expect(call).toEqual({
      route: { method: "POST", path: `${FLAG_ROUTE}/advance` },
      body: { reason: REASON, base_revision: 7, to_stage: 2 },
    });
  });

  it.each(["app", "flag", "reason", "base-revision"])(
    "names --%s and the command to run when it is missing, and builds no call",
    (key) => {
      const call = advanceCallOf(readOf(without(ADVANCE_OPTIONS, key)));
      expect(call).toEqual({
        problem: expect.stringContaining(`Missing --${key}.`),
      });
      expect(call).toEqual({
        problem: expect.stringContaining("Run `harness flag app advance"),
      });
    },
  );

  it.each(["7.5", "seven", "-1"])(
    "refuses --base-revision %j, which is not a whole number",
    (value) => {
      const call = advanceCallOf(
        readOf({ ...ADVANCE_OPTIONS, "base-revision": value }),
      );
      expect(call).toEqual({
        problem: expect.stringContaining(
          "--base-revision must be a whole number",
        ),
      });
    },
  );

  it.each(["two", "1.5", "-2"])(
    "refuses --to-stage %j, which is not a whole number",
    (value) => {
      const call = advanceCallOf(
        readOf({ ...ADVANCE_OPTIONS, "to-stage": value }),
      );
      expect(call).toEqual({
        problem: expect.stringContaining("--to-stage must be a whole number"),
      });
    },
  );
});

describe("returnCallOf builds one POST to the return route with its body", () => {
  it("posts the reason, base revision and to_stage to the return route", () => {
    expect(returnCallOf(readOf(RETURN_OPTIONS))).toEqual({
      route: { method: "POST", path: `${FLAG_ROUTE}/return` },
      body: { reason: REASON, base_revision: 7, to_stage: 1 },
    });
  });

  it("accepts --to-stage 0, which turns the flag off", () => {
    expect(
      returnCallOf(readOf({ ...RETURN_OPTIONS, "to-stage": "0" })),
    ).toEqual({
      route: { method: "POST", path: `${FLAG_ROUTE}/return` },
      body: { reason: REASON, base_revision: 7, to_stage: 0 },
    });
  });

  it("names --to-stage as required and builds no call when it is missing", () => {
    const call = returnCallOf(readOf(without(RETURN_OPTIONS, "to-stage")));
    expect(call).toEqual({
      problem: expect.stringContaining("Missing --to-stage."),
    });
    expect(call).toEqual({
      problem: expect.stringContaining("Run `harness flag app return"),
    });
  });

  it.each(["app", "flag", "reason", "base-revision"])(
    "names --%s when it is missing, and builds no call",
    (key) => {
      const call = returnCallOf(readOf(without(RETURN_OPTIONS, key)));
      expect(call).toEqual({
        problem: expect.stringContaining(`Missing --${key}.`),
      });
    },
  );

  it.each(["one", "1.5", "-1"])(
    "refuses --to-stage %j, which is not a whole number",
    (value) => {
      const call = returnCallOf(
        readOf({ ...RETURN_OPTIONS, "to-stage": value }),
      );
      expect(call).toEqual({
        problem: expect.stringContaining("--to-stage must be a whole number"),
      });
    },
  );
});

describe("returnCallOf names the stage record that the return closes", () => {
  it("sends stage_record_id as a whole number when the call names --stage-record-id", () => {
    expect(
      returnCallOf(readOf({ ...RETURN_OPTIONS, "stage-record-id": "12" })),
    ).toEqual({
      route: { method: "POST", path: `${FLAG_ROUTE}/return` },
      body: {
        reason: REASON,
        base_revision: 7,
        to_stage: 1,
        stage_record_id: 12,
      },
    });
  });

  it("sends the body as before when the call names no --stage-record-id", () => {
    expect(returnCallOf(readOf(RETURN_OPTIONS))).toStrictEqual({
      route: { method: "POST", path: `${FLAG_ROUTE}/return` },
      body: { reason: REASON, base_revision: 7, to_stage: 1 },
    });
  });

  it("refuses --stage-record-id abc, which is not a whole number, and builds no call", () => {
    const call = returnCallOf(
      readOf({ ...RETURN_OPTIONS, "stage-record-id": "abc" }),
    );
    expect(call).toEqual({
      problem: expect.stringContaining(
        "--stage-record-id must be a whole number",
      ),
    });
  });
});
