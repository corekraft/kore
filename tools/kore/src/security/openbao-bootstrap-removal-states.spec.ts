import { describe, expect, test } from "vitest";
import {
  isDenied,
  noAnswer,
  notAProof,
  parseStates,
  stateOf,
} from "./openbao-bootstrap-removal-states.js";

describe("parseStates", () => {
  test("reads each key=value line, and trims the value", () => {
    const states = parseStates("ordinary_code=0\nordinary_message= done \n");

    expect(states.get("ordinary_code")).toBe("0");
    expect(states.get("ordinary_message")).toBe("done");
  });

  test("keeps the text after the first equals sign, so a value may hold one", () => {
    const states = parseStates("token_path=a=b\n");

    expect(states.get("token_path")).toBe("a=b");
  });

  test("skips a line with no key before the equals sign, and a line with no equals sign", () => {
    const states = parseStates("=orphan\nnot a state\n");

    expect(states.size).toBe(0);
  });
});

describe("stateOf", () => {
  test("gives the value of a key that holds one", () => {
    expect(stateOf(new Map([["ordinary_code", "0"]]), "ordinary_code")).toBe(
      "0",
    );
  });

  test("gives nothing for a key that is missing or holds an empty value", () => {
    const states = new Map([["empty", ""]]);

    expect(stateOf(states, "missing")).toBeUndefined();
    expect(stateOf(states, "empty")).toBeUndefined();
  });
});

describe("isDenied", () => {
  test("recognises a 403 that says permission denied", () => {
    expect(isDenied("Code: 403. Errors: * permission denied")).toBe(true);
  });

  test("does not count a 403 that gives another reason, nor a permission message without the code", () => {
    expect(isDenied("Code: 403. Errors: * wrong token")).toBe(false);
    expect(isDenied("permission denied")).toBe(false);
  });

  test("gives false when there is no message", () => {
    expect(isDenied(undefined)).toBe(false);
  });
});

describe("noAnswer", () => {
  test("names what gave no answer, and says nothing is reported as removed", () => {
    const error = noAnswer("the ordinary login");

    expect(error.message).toBe(
      "the ordinary login gave no answer, so it is not a proof. Nothing is reported as removed. Run the removal again, then check the ordinary login in OpenBao.",
    );
  });
});

describe("notAProof", () => {
  test("gives the message it is given, and says how to go on", () => {
    const error = notAProof("the disable", "mount busy");

    expect(error.message).toBe(
      "the disable is not a proof, so nothing is reported as removed: mount busy. Fix the cause, then run the removal again.",
    );
  });

  test("names the missing message as no message", () => {
    expect(notAProof("the disable", undefined).message).toContain(
      "no message. Fix the cause",
    );
  });
});
