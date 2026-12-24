import { describe, expect, it } from "vitest";
import { titlesHeldOf, withNotices } from "./held-titles.js";

const TITLE = /^\$\.pulls\[(\d+)\]\.title$/;
const urlOf = (index: number) =>
  `https://github.com/corekraft/kore/pull/${40 + index}`;

const noticeOf = (number: number, rules: string) =>
  `The title of https://github.com/corekraft/kore/pull/${number} breaks the ${rules} rule. The record holds \`#${number}: title not shown\` in its place. Change that title to show it.\n`;

describe("a refused title", () => {
  it("gets a text with the number of its item, and a notice that names the item and the rule", () => {
    const refused = [{ pointer: "$.pulls[2].title", rule: "path or address" }];

    const held = titlesHeldOf(refused, TITLE, urlOf);

    expect([...held.texts]).toEqual([[2, "#42: title not shown"]]);
    expect(held.notices).toEqual([noticeOf(42, "path or address")]);
    expect(held.others).toEqual([]);
  });

  it("gets one notice that names each rule it breaks", () => {
    const refused = [
      { pointer: "$.pulls[0].title", rule: "path or address" },
      { pointer: "$.pulls[0].title", rule: "owner name or secret" },
    ];

    const held = titlesHeldOf(refused, TITLE, urlOf);

    expect(held.notices).toEqual([
      noticeOf(40, "path or address and the owner name or secret"),
    ]);
  });
});

describe("a refused text that is no title", () => {
  it("is handed back, so that the caller can stop the post", () => {
    const own = [
      { pointer: "$.now", rule: "path or address" },
      { pointer: "$.pulls[0].waitingOn", rule: "owner name or secret" },
    ];

    const held = titlesHeldOf(own, TITLE, urlOf);

    expect(held.others).toEqual(own);
    expect([...held.texts]).toEqual([]);
    expect(held.notices).toEqual([]);
  });
});

describe("the output that names the replaced titles", () => {
  it("holds the notices before the lines that the outcome had", () => {
    const outcome = { ok: true as const, stdout: "sent\n", stderr: ["size\n"] };

    expect(withNotices(outcome, ["replaced\n"])).toEqual({
      ...outcome,
      stderr: ["replaced\n", "size\n"],
    });
  });

  it("holds the notices beside a refusal", () => {
    const outcome = { ok: false as const, stderr: ["not sent\n"] };

    expect(withNotices(outcome, ["replaced\n"])).toEqual({
      ok: false,
      stderr: ["replaced\n", "not sent\n"],
    });
  });

  it("is the outcome as it was when no title was replaced", () => {
    const outcome = { ok: true as const, stdout: "sent\n" };

    expect(withNotices(outcome, [])).toBe(outcome);
  });
});
