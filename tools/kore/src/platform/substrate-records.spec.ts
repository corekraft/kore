import { describe, expect, test } from "vitest";
import {
  noMoreActorsThanRecords,
  noSignIn,
  noneSuspended,
  parseRecordFacts,
  type RecordFacts,
} from "./substrate-records.js";

const logs =
  "kubectl --context k3d-kore-local logs deployment/agent-runtime --namespace agent-runtime--nonprod";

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

    expect(parseRecordFacts(text, "held.json", logs)).toEqual(signedIn);
  });

  test("a record with no sign-in field is not signed in", () => {
    const text = JSON.stringify({ state: "WARM", spec: {} });

    expect(parseRecordFacts(text, "warm.json", logs).signIn).toBe(false);
  });

  test("refuses a record file that is not JSON, and names the file", () => {
    expect(() => parseRecordFacts("{", "c.json", logs)).toThrow(
      /c\.json.*not JSON.*kubectl --context k3d-kore-local logs deployment\/agent-runtime --namespace agent-runtime--nonprod.*kore platform up --environment local again/s,
    );
  });

  test("refuses a sign-in value that is not true or false, and names the file and the rerun", () => {
    const text = JSON.stringify({ state: "HELD", spec: { signIn: "yes" } });

    expect(() => parseRecordFacts(text, "d.json", logs)).toThrow(
      /d\.json.*signIn.*true or false.*kore platform up --environment local again/s,
    );
  });

  test("refuses a record file with no state text, and names the file and the rerun", () => {
    const text = JSON.stringify({ spec: { signIn: false } });

    expect(() => parseRecordFacts(text, "e.json", logs)).toThrow(
      /e\.json.*no state.*kore platform up --environment local again/s,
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

describe("noMoreActorsThanRecords", () => {
  test("is false when the actor directories outnumber the records that are not GONE", () => {
    expect(noMoreActorsThanRecords(2, [signedIn, gone])).toBe(false);
  });

  test("is true when the actor directories do not outnumber the records that are not GONE", () => {
    expect(noMoreActorsThanRecords(1, [signedIn, gone])).toBe(true);
  });

  test("is true when there are no actor directories", () => {
    expect(noMoreActorsThanRecords(0, [])).toBe(true);
  });
});
