// Each field reader of a capability map: its value when the rule holds, and the message and fix it reports when it does not. The report callback is faked, so each reader is tested alone (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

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

const ADRS: ReadonlyMap<number, string> = new Map([[193, "accepted"]]);

/** A fake report callback: each message and fix the reader reports is recorded on it. */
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
      "capabilities entry has no title",
      "add title: to the capability; every capability carries each field the list names",
    );
    expect(textOf(new Map([["title", " "]]), "title", report)).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "capabilities title is not a non-empty string",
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
      "use one of decided, contract, built, proven, live",
    );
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
  it("is empty when the field is absent, and names each ADR that exists", () => {
    const { report } = reporter();
    expect(decidedByOf(new Map(), report, ADRS)).toEqual([]);
    expect(
      decidedByOf(new Map([["decided-by", ["193"]]]), report, ADRS),
    ).toEqual([193]);
    expect(report).not.toHaveBeenCalled();
  });

  it("reports a value that is not a list of whole numbers, and an ADR the tree does not hold", () => {
    const { report } = reporter();
    expect(
      decidedByOf(new Map([["decided-by", "193"]]), report, ADRS),
    ).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "decided-by is not a list of ADR numbers",
      "list the ADR numbers that decide the capability, e.g. decided-by: [193]",
    );
    expect(
      decidedByOf(new Map([["decided-by", ["0193"]]]), report, ADRS),
    ).toBeNull();
    expect(
      decidedByOf(new Map([["decided-by", ["999"]]]), report, ADRS),
    ).toBeNull();
    expect(report).toHaveBeenLastCalledWith(
      "decided-by names ADR 999, which does not exist",
      "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it",
    );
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
