import { describe, expect, it, vi } from "vitest";
import {
  decidedByOf,
  environmentsOf,
  flagOf,
  itemsOf,
  productsOf,
  statusOf,
  textOf,
} from "./domain-capability-fields.js";
import type { Flow } from "./flow-value.js";

function reporter() {
  return { report: vi.fn<(message: string, fix: string) => void>() };
}

describe("textOf", () => {
  it("reads a non-empty text field, and reports a missing or blank one", () => {
    const { report } = reporter();
    expect(textOf(new Map([["title", "Check"]]), "title", report)).toBe(
      "Check",
    );
    expect(report).not.toHaveBeenCalled();
    expect(textOf(new Map(), "title", report)).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "title is missing",
      "add title: to the capability; every capability carries each field the list names",
    );
    expect(textOf(new Map([["title", " "]]), "title", report)).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "title is not a non-empty string",
      "write title as text",
    );
  });
});

describe("statusOf", () => {
  it("reads a rung of the ladder, and reports a status off it", () => {
    const { report } = reporter();
    expect(statusOf(new Map([["status", "proven"]]), report)).toBe("proven");
    expect(statusOf(new Map([["status", "shipped"]]), report)).toBeNull();
    expect(report).toHaveBeenCalledWith(
      "status shipped is not on the capability ladder",
      "use one of decided, contract, built-dark, proven, live",
    );
  });

  it("reads the token built-dark as the built rung", () => {
    const { report } = reporter();
    expect(statusOf(new Map([["status", "built-dark"]]), report)).toBe("built");
    expect(report).not.toHaveBeenCalled();
  });

  it("still reads the token built as the built rung", () => {
    const { report } = reporter();
    expect(statusOf(new Map([["status", "built"]]), report)).toBe("built");
    expect(report).not.toHaveBeenCalled();
  });
});

describe("flagOf", () => {
  it("reads a flag name, or flag none with the reason that explains it", () => {
    const { report } = reporter();
    expect(flagOf(new Map([["flag", "kb.health"]]), report)).toEqual({
      kind: "flag",
      name: "kb.health",
    });
    expect(
      flagOf(
        new Map([
          ["flag", "none"],
          ["flag-reason", "no-behaviour-change"],
        ]),
        report,
      ),
    ).toEqual({ kind: "none", reason: "no-behaviour-change" });
    expect(flagOf(new Map([["flag", "none"]]), report)).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "flag none has no flag-reason",
      "add flag-reason: with why no flag guards it; only no-behaviour-change or pre-flag capabilities may use none",
    );
  });

  it("refuses a flag-reason beside a named flag, and a flag name that is not a name", () => {
    const { report } = reporter();
    expect(
      flagOf(
        new Map([
          ["flag", "kb.health"],
          ["flag-reason", "why"],
        ]),
        report,
      ),
    ).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "flag-reason explains flag none only",
      "remove flag-reason, or set flag: none",
    );
    expect(flagOf(new Map([["flag", "Kb_Health"]]), report)).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "flag Kb_Health is not a flag name",
      "name the flag in lowercase, such as kb.health, or write flag: none with a flag-reason",
    );
  });
});

describe("productsOf and itemsOf", () => {
  it("read a non-empty list of product slugs, and a list of positive issue numbers", () => {
    const { report } = reporter();
    expect(productsOf(new Map([["products", ["kore-local"]]]), report)).toEqual(
      ["kore-local"],
    );
    expect(productsOf(new Map([["products", []]]), report)).toBeNull();
    expect(itemsOf(new Map([["items", ["2278", "2343"]]]), report)).toEqual([
      2278, 2343,
    ]);
    expect(itemsOf(new Map([["items", []]]), report)).toEqual([]);
    expect(itemsOf(new Map([["items", ["0"]]]), report)).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "items is not a list of issue numbers",
      "list the issue numbers the capability is built in, e.g. items: [2278]",
    );
  });
});

describe("decidedByOf", () => {
  it("is empty when the field is absent, and reads each ADR number without checking it exists", () => {
    const { report } = reporter();
    expect(decidedByOf(new Map(), report)).toEqual([]);
    expect(
      decidedByOf(new Map([["decided-by", ["193", "999"]]]), report),
    ).toEqual([193, 999]);
    expect(report).not.toHaveBeenCalled();
  });

  it("reports a value that is not a list of whole numbers", () => {
    const { report } = reporter();
    expect(decidedByOf(new Map([["decided-by", "193"]]), report)).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "decided-by is not a list of ADR numbers",
      "list the ADR numbers that decide the capability, e.g. decided-by: [193]",
    );
    expect(decidedByOf(new Map([["decided-by", ["0193"]]]), report)).toBeNull();
    expect(report).toHaveBeenCalledTimes(2);
  });
});

describe("environmentsOf", () => {
  it("reads a map from environment name to its evidence, and an empty map is no activation yet", () => {
    const { report } = reporter();
    expect(
      environmentsOf(
        new Map([["environments", new Map([["local", "outcome 12"]])]]),
        report,
      ),
    ).toEqual(new Map([["local", "outcome 12"]]));
    expect(
      environmentsOf(new Map([["environments", new Map()]]), report),
    ).toEqual(new Map());
  });

  it("accepts a hyphenated environment name such as kore-vps beside local", () => {
    const { report } = reporter();
    const both: Flow = new Map([
      ["local", "outcome 12"],
      ["kore-vps", "flag.activated 2026-11-29"],
    ]);
    expect(environmentsOf(new Map([["environments", both]]), report)).toEqual(
      both,
    );
    expect(report).not.toHaveBeenCalled();
  });

  it("reports a key that is not an environment name, and evidence that is blank", () => {
    const { report } = reporter();
    const badKey: Flow = new Map([["Local", "outcome 12"]]);
    expect(
      environmentsOf(new Map([["environments", badKey]]), report),
    ).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "environments key Local is not an environment name",
      "name the environment in lowercase, such as local or kore-vps",
    );
    const blank: Flow = new Map([["local", " "]]);
    expect(
      environmentsOf(new Map([["environments", blank]]), report),
    ).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "environments local has no evidence",
      "write the activation evidence for local as a non-empty string",
    );
  });
});
