import { describe, expect, test } from "vitest";
import {
  noSignIn,
  noUnrecordedActor,
  noneSuspended,
  parseRecordFacts,
  type RecordFacts,
} from "./substrate-records.js";

const signedIn: RecordFacts = {
  id: "held",
  state: "HELD",
  runState: "RUNNING",
  signIn: true,
};
const suspended: RecordFacts = {
  id: "warm",
  state: "WARM",
  runState: "SUSPENDED",
  signIn: false,
};
const gone: RecordFacts = {
  id: "gone",
  state: "GONE",
  runState: "SUSPENDED",
  signIn: true,
};

describe("parseRecordFacts", () => {
  test("reads the id, the state, the run state and the sign-in of a record file", () => {
    const text = JSON.stringify({
      state: "HELD",
      runState: "RUNNING",
      spec: { signIn: true },
    });

    expect(parseRecordFacts(text, "held.json")).toEqual(signedIn);
  });

  test("a record with no sign-in field is not signed in", () => {
    const text = JSON.stringify({ state: "WARM", spec: {} });

    expect(parseRecordFacts(text, "warm.json").signIn).toBe(false);
  });

  test("refuses a record file that is not JSON, and names the file", () => {
    expect(() => parseRecordFacts("{", "c.json")).toThrow(/c\.json.*not JSON/s);
  });

  test("refuses a sign-in value that is not true or false, and names the file", () => {
    const text = JSON.stringify({ state: "HELD", spec: { signIn: "yes" } });

    expect(() => parseRecordFacts(text, "d.json")).toThrow(
      /d\.json.*signIn.*true or false/s,
    );
  });
});

describe("noSignIn", () => {
  test("is false when a record that is not GONE has a sign-in", () => {
    expect(noSignIn([signedIn])).toBe(false);
  });

  test("is true when the only sign-in belongs to a GONE record", () => {
    expect(noSignIn([gone])).toBe(true);
  });
});

describe("noneSuspended", () => {
  test("is false when a record that is not GONE is suspended", () => {
    expect(noneSuspended([suspended])).toBe(false);
  });

  test("is true when the only suspended record is GONE", () => {
    expect(noneSuspended([gone, signedIn])).toBe(true);
  });
});

describe("noUnrecordedActor", () => {
  test("is false when an actor name in the actors directory has no record", () => {
    expect(noUnrecordedActor(["held", "orphan"], [signedIn])).toBe(false);
  });

  test("is true when every actor name has a record, including a GONE one", () => {
    expect(noUnrecordedActor(["held", "gone"], [signedIn, gone])).toBe(true);
  });
});
