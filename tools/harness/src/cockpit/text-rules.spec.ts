import { describe, expect, it } from "vitest";
import examples from "../../../../apps/undercurrent/schema/text-examples.json" with { type: "json" };
import list from "../../../../apps/undercurrent/schema/text-rules.json" with { type: "json" };
import held from "./text-rules.json" with { type: "json" };
import snapshot from "./snapshot.schema.json" with { type: "json" };
import {
  brokenRulesOf,
  fixOfRule,
  isSlug,
  LINK_SHAPE,
  RULE_SHAPES,
  SLUG_SHAPE,
  type RecordKind,
} from "./text-rules.js";

const KINDS: RecordKind[] = ["lane", "factory", "snapshot", "lane-subject"];

interface Example {
  rule?: string;
  record?: string;
  parts: string[];
}

function casesOf(found: Example[]) {
  return found.flatMap(({ rule, record, parts }) =>
    KINDS.filter((kind) => record === undefined || record === kind).map(
      (kind) => ({ rule, kind, text: parts.join("") }),
    ),
  );
}

describe("the one rule list on the one example set", () => {
  it.each(casesOf(examples.refused))(
    "refuses a $kind text under the $rule rule: $text",
    ({ rule, kind, text }) => {
      expect(brokenRulesOf(text, kind)).toContain(rule);
    },
  );

  it.each(casesOf(examples.allowed))(
    "takes a $kind text: $text",
    ({ kind, text }) => {
      expect(brokenRulesOf(text, kind)).toEqual([]);
    },
  );

  it("has a refused example for each rule of the list", () => {
    const shown = new Set(examples.refused.map((each) => each.rule));

    expect(
      list.rules.map((each) => each.name).filter((name) => !shown.has(name)),
    ).toEqual([]);
  });

  it.each(examples.allowedSlugs)("takes the slug %s", (slug) => {
    expect(isSlug(slug)).toBe(true);
  });

  it.each(examples.refusedSlugs)("refuses the slug %s", (slug) => {
    expect(isSlug(slug)).toBe(false);
  });
});

describe("the list that the harness holds", () => {
  it("is the list of the schema, so that a harness build needs no other folder", () => {
    expect(held).toEqual(list);
  });

  it("names as commit fields each field of the snapshot layout that holds a commit", () => {
    const fields: string[] = [];
    JSON.stringify(snapshot, (key, value) => {
      if (value?.$ref === "#/$defs/commit") {
        fields.push(key);
      }
      return value;
    });

    expect(fields.sort()).toEqual([...list.commitFields].sort());
  });
});

function written({ source, flags }: RegExp) {
  return { source, flags };
}

describe("the patterns that the harness writes out", () => {
  it("are the rules of the list, each with its flags", () => {
    expect(
      Object.entries(RULE_SHAPES).map(([name, shape]) => [
        name,
        written(shape),
      ]),
    ).toEqual(
      list.rules.map(
        (
          rule: { name: string; ignoreCase?: boolean } & {
            pattern: string;
          },
        ) => [
          rule.name,
          written(
            new RegExp(rule.pattern, rule.ignoreCase === true ? "iu" : "u"),
          ),
        ],
      ),
    );
  });

  it("read a link and a slug as the list writes them", () => {
    expect(written(LINK_SHAPE)).toEqual(
      written(new RegExp(list.linkPattern, "gu")),
    );
    expect(written(SLUG_SHAPE)).toEqual(
      written(new RegExp(list.slugPattern, "u")),
    );
  });
});

describe("each rule of the list names the fix that a refusal prints", () => {
  it.each(Object.keys(RULE_SHAPES))(
    "gives the rule %s a fix that starts with Remove or Reword",
    (rule) => {
      expect(fixOfRule(rule)).toMatch(/^(Remove|Reword) /u);
    },
  );

  it("refuses a rule with no fix, and names the table that needs it", () => {
    expect(() => fixOfRule("no-such-rule")).toThrow(
      "No fix is written for the rule no-such-rule. Add it to RULE_FIXES in tools/harness/src/cockpit/text-rules.ts.",
    );
  });
});
