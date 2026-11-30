import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRIEF_FIELDS } from "./brief.js";

const ROOT = join(import.meta.dirname, "../../../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const FORM = ".github/ISSUE_TEMPLATE/decision-brief.yml";

/** The four two-way-door tests of ADR 0191, in the form's order. */
const TESTS_ID = "two-way-tests";

/** The fields a decision brief carries, in the order the owner reads them (ADR 0191). */
const FIELD_IDS = [
  "question",
  "category",
  "options",
  "evidence",
  "recommendation",
  TESTS_ID,
  "reversibility",
  "unblocks",
  "default",
];

interface FormItem {
  readonly type: string;
  readonly id: string | undefined;
  readonly text: string;
}

/**
 * The top-level entries of a GitHub issue form's `body:` list. The form is
 * a YAML file and the harness has no YAML parser, so the structure is read
 * from the layout this file uses: each entry opens with `  - type:`.
 */
function formItems(yaml: string): FormItem[] {
  const lines = yaml.split("\n");
  const bodyAt = lines.indexOf("body:");
  const chunks: string[][] = [];
  for (const line of lines.slice(bodyAt + 1)) {
    const last = chunks.at(-1);
    if (line.startsWith("  - type: ")) {
      chunks.push([line]);
    } else if (last) {
      last.push(line);
    }
  }
  return chunks.map((chunk) => {
    const text = chunk.join("\n");
    const type = /^  - type: (\S+)/.exec(text)?.[1] ?? "";
    const id = /^    id: (\S+)$/m.exec(text)?.[1];
    return { type, id, text };
  });
}

const fields = (items: FormItem[]) => items.filter((item) => item.id);

const isRequired = (item: FormItem) =>
  item.text.includes("    validations:\n      required: true");

describe("the decision brief issue form", () => {
  const yaml = read(FORM);
  const items = formItems(yaml);

  it("applies shape:decision to every issue it files", () => {
    expect(yaml).toMatch(/^labels: \["shape:decision"\]$/m);
  });

  it("asks for every brief field, in the order the owner reads them", () => {
    expect(fields(items).map((item) => item.id)).toEqual(FIELD_IDS);
  });

  it("labels each field with the heading the brief parser reads it under", () => {
    const labels = [...yaml.matchAll(/^      label: (.+)$/gm)].map(
      (match) => match[1],
    );
    expect(labels).toEqual(BRIEF_FIELDS.map((field) => field.heading));
  });

  it("requires every field except the four two-way-door tests", () => {
    const required = fields(items).filter((item) => item.id !== TESTS_ID);
    expect(required.length).toBe(FIELD_IDS.length - 1);
    for (const item of required) {
      expect(isRequired(item), `${item.id} must be required`).toBe(true);
    }
  });

  it("never requires the tests, so an honest unticked test can be filed", () => {
    const tests = items.find((item) => item.id === TESTS_ID);
    expect(tests?.type).toBe("checkboxes");
    expect(tests?.text).not.toContain("required: true");
  });

  it("lists the four tests of ADR 0191 as unrequired checkboxes", () => {
    const tests = items.find((item) => item.id === TESTS_ID);
    const options = [...(tests?.text ?? "").matchAll(/- label: (.+)/g)].map(
      (match) => match[1],
    );
    expect(options).toHaveLength(4);
    expect(options[0]).toMatch(/off flag/);
    expect(options[0]).toMatch(/changes no behaviour/);
    expect(options[1]).toMatch(/revert/);
    expect(options[2]).toMatch(/external effect/i);
    expect(options[3]).toMatch(/destroys nothing/i);
    expect(options[3]).toMatch(/supersedes no accepted ADR/);
    expect(tests?.text.match(/required: false/g)).toHaveLength(4);
  });

  it("says in its help text that an unticked test makes the decision one-way", () => {
    const tests = items.find((item) => item.id === TESTS_ID);
    expect(tests?.text).toContain("makes the decision one-way");
  });

  it("offers product scope, architecture, an ADR refinement and another reserved category", () => {
    const category = items.find((item) => item.id === "category");
    expect(category?.type).toBe("dropdown");
    for (const option of [
      "Product scope",
      "Architecture",
      "ADR refinement",
      "Another reserved category",
    ]) {
      expect(category?.text).toContain(option);
    }
  });
});

describe("the decision terms in the glossary", () => {
  // The shared decision terms are defined once, in the context map; the roles stay in the factory glossary.
  const contextMap = read("docs/domains/context-map.md");
  const glossary = read("docs/domains/factory/GLOSSARY.md");

  it.each([
    ["Decision brief", contextMap],
    ["Two-way door", contextMap],
    ["One-way door", contextMap],
    ["Researcher", glossary],
    ["Challenger", glossary],
  ])("defines %s", (term, text) => {
    expect(text).toContain(`**${term}**:`);
  });

  it.each(["Decision brief", "Two-way door", "One-way door"])(
    "does not define %s again in the factory glossary",
    (term) => {
      expect(glossary).not.toContain(`**${term}**:`);
    },
  );
});
