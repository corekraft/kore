import { describe, expect, test } from "vitest";
import { WayBack } from "./openbao-local-login-way-back.js";

describe("WayBack", () => {
  test("prints each failed action in the order it failed", async () => {
    const lines: string[] = [];
    const way = new WayBack((line) => lines.push(line));

    await way.attempt("first", () => Promise.reject(new Error("one")));
    await way.attempt("second", () => Promise.reject(new Error("two")));

    expect(lines).toEqual([
      "step 8 way-back: first failed, one",
      "step 8 way-back: second failed, two",
    ]);
  });

  test("throws every failed action in one error", async () => {
    const way = new WayBack(() => undefined);

    await way.attempt("first", () => Promise.reject(new Error("one")));
    await way.attempt("second", () => Promise.reject(new Error("two")));

    expect(() => way.finish(true)).toThrow(
      "The way back failed: first failed, one; second failed, two",
    );
  });

  test("prints no removed line and throws nothing when it removed nothing", () => {
    const lines: string[] = [];
    const way = new WayBack((line) => lines.push(line));

    way.finish(true);

    expect(lines).toEqual([]);
  });

  test("names the actions it removed in one line, when the proof started", async () => {
    const lines: string[] = [];
    const way = new WayBack((line) => lines.push(line));

    await way.undo("service account openbao-bootstrap", () =>
      Promise.resolve(),
    );
    way.finish(true);

    expect(lines).toEqual([
      "step 8 way-back: removed service account openbao-bootstrap",
    ]);
  });

  test("prints no removed line when the proof did not start", async () => {
    const lines: string[] = [];
    const way = new WayBack((line) => lines.push(line));

    await way.undo("state directory", () => Promise.resolve());
    way.finish(false);

    expect(lines).toEqual([]);
  });
});
