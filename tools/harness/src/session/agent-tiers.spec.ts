import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDefinition } from "./agent-definition.js";
import { displayName } from "./models.js";

const ROOT = join(import.meta.dirname, "../../../..");
const FACTORY_ADRS = "docs/domains/factory/decisions/";
const adr = readFileSync(
  join(ROOT, FACTORY_ADRS + "0078-agent-roles-run-as-herdr-panes.md"),
  "utf8",
);

function tiers(): Map<string, { family: string; effort?: string }> {
  const rows = new Map<string, { family: string; effort?: string }>();
  for (const line of adr.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    const tier = /^(Haiku|Sonnet|Opus)(?:, (low|medium|high|max))?$/.exec(
      cells[2] ?? "",
    );
    if (cells[1] && tier?.[1]) {
      rows.set(cells[1].toLowerCase(), {
        family: tier[1],
        ...(tier[2] === undefined ? {} : { effort: tier[2] }),
      });
    }
  }
  for (const line of adr.split("\n")) {
    const row = /^- (\w+): (Haiku|Sonnet|Opus), (low|medium|high|max)\.$/.exec(
      line,
    );
    if (row?.[1] && row[2]) {
      rows.set(row[1].toLowerCase(), { family: row[2], effort: row[3] ?? "" });
    }
  }
  return rows;
}

const definitions = (): Map<string, string> =>
  new Map(
    readdirSync(join(ROOT, ".claude/agents"))
      .filter((file) => file.endsWith(".md"))
      .map((file) => [
        file.slice(0, -3),
        readFileSync(join(ROOT, ".claude/agents", file), "utf8"),
      ]),
  );

describe("agent definitions match the ADR 0078 tier table", () => {
  it("reads the table's roles, so an unreadable table cannot pass the test vacuously", () => {
    expect([...tiers().keys()]).toEqual(
      expect.arrayContaining(["reader", "writer", "judge"]),
    );
  });

  it.each(["reader", "writer", "judge", "challenger"])(
    "%s has a definition whose model and effort are the table's",
    (role) => {
      const markdown = definitions().get(role);
      expect(markdown, `.claude/agents/${role}.md must exist`).toBeDefined();
      const found = parseDefinition(markdown ?? "");
      const expected = tiers().get(role);
      expect(displayName(found.model ?? "")).toMatch(
        new RegExp(`^${expected?.family ?? "none"} `),
      );
      expect(found.effort).toBe(expected?.effort);
    },
  );

  it("any other definition that names a role in the table also matches it", () => {
    for (const [role, markdown] of definitions()) {
      const expected = tiers().get(role);
      if (expected === undefined) {
        continue;
      }
      const found = parseDefinition(markdown);
      expect(displayName(found.model ?? ""), role).toMatch(
        new RegExp(`^${expected.family} `),
      );
      if (expected.effort !== undefined) {
        expect(found.effort, role).toBe(expected.effort);
      }
    }
  });
});

describe("agent definitions bound each role's tools", () => {
  it("only the writer may edit files", () => {
    for (const role of ["reader", "judge"]) {
      const tools = parseDefinition(definitions().get(role) ?? "").tools ?? [];
      expect(
        tools.filter((t) => /^(Edit|Write|NotebookEdit)$/.test(t)),
        role,
      ).toEqual([]);
    }
  });

  it("pins each bounded role's tools, so widening one is a reviewed change", () => {
    const tools = (role: string) =>
      parseDefinition(definitions().get(role) ?? "").tools;
    expect(tools("reader")).toEqual(["Read", "Grep", "Glob", "Bash"]);
    expect(tools("judge")).toEqual(["Bash", "Glob", "Grep", "Read"]);
    expect(tools("writer")).toEqual([
      "Bash",
      "Edit",
      "Glob",
      "Grep",
      "Read",
      "Skill",
      "Write",
    ]);
  });
});

describe("every agent definition runs on Haiku or Sonnet", () => {
  it("lists the definitions, so an empty folder cannot pass vacuously", () => {
    expect([...definitions().keys()].sort()).toEqual([
      "advisor",
      "answerer",
      "challenger",
      "decision-page",
      "evidence-freshness",
      "goal-check",
      "griller",
      "judge",
      "judgment",
      "principles-review",
      "product-lead",
      "reader",
      "release-gate",
      "researcher",
      "ticket-review",
      "writer",
    ]);
  });

  it.each([...definitions()])(
    "%s declares a Haiku or Sonnet model",
    (role, markdown) => {
      const { model } = parseDefinition(markdown);
      expect(
        model,
        `.claude/agents/${role}.md must declare a model`,
      ).toBeDefined();
      expect(displayName(model ?? "")).toMatch(/^(Haiku|Sonnet) /);
    },
  );
});

describe("no agent fills a role the loop retired", () => {
  it("has no definition for the refiner, which no session launches", () => {
    expect([...definitions().keys()]).not.toContain("refiner");
  });
});

describe("no agent fills the orchestrator or concierge role", () => {
  it("has no definition for either, since `orchestrate tick --idea <n> --loop` and the person's main session do that work", () => {
    expect([...definitions().keys()]).not.toContain("orchestrator");
    expect([...definitions().keys()]).not.toContain("concierge");
  });
});

describe("the judge states which safety patterns merge without the owner", () => {
  const body = (role: string) => definitions().get(role) ?? "";

  it.each(["judge"])(
    "%s keeps a cluster-facing no-behaviour-change behind its live run",
    (role) => {
      expect(body(role)).toMatch(/cluster-facing[\s\S]*live run/);
    },
  );

  it("judge names the developer tooling ADR by name instead of copying the rule", () => {
    expect(body("judge")).toContain(
      "The judge precheck treats developer tooling as no behaviour change",
    );
  });
});

describe("every agent definition", () => {
  it("runs on Haiku or Sonnet, so no spawned pane picks a free model", () => {
    const offenders = [...definitions()]
      .map(([role, body]) => [role, parseDefinition(body).model] as const)
      .filter(([, model]) => model !== undefined)
      .filter(
        ([, model]) =>
          !/^(Haiku|Sonnet) /.test(displayName(model as string) ?? ""),
      )
      .map(([role]) => role);
    expect(offenders).toEqual([]);
  });
});

describe("the principles-review definition", () => {
  const found = () =>
    parseDefinition(definitions().get("principles-review") ?? "");

  it("declares Sonnet at medium, so session spawn accepts the role and it never inherits its caller's model", () => {
    expect(displayName(found().model ?? "")).toMatch(/^Sonnet /);
    expect(found().effort).toBe("medium");
  });

  it("has no tool that edits a file", () => {
    expect(found().tools ?? []).not.toEqual(expect.arrayContaining(["Edit"]));
    expect(found().tools).toEqual(["Read", "Grep", "Glob", "Bash"]);
  });
});

describe("the advisor definition", () => {
  const body = () => definitions().get("advisor") ?? "";
  const found = () => parseDefinition(body());

  it("declares Sonnet at high, as the owner directed on 2026-11-16 (ADR 0120)", () => {
    expect(displayName(found().model ?? "")).toMatch(/^Sonnet /);
    expect(found().effort).toBe("high");
  });

  it("no definition runs on Opus, so the advisor is no exception to the Haiku or Sonnet rule", () => {
    const onOpus = [...definitions()]
      .filter(([, markdown]) =>
        displayName(parseDefinition(markdown).model ?? "")?.startsWith("Opus "),
      )
      .map(([role]) => role);
    expect(onOpus).toEqual([]);
  });

  it("is read-only: no tool edits a file", () => {
    expect(found().tools).toEqual(["Read", "Grep", "Glob", "Bash"]);
  });

  it("hands reads to Haiku readers and records through the decision tool", () => {
    expect(body()).toContain("reader");
    expect(body()).toContain("node skills/bin/harness.mjs decision make");
  });

  it("never downgrades a reserved question, and names the reserved decisions ADR by name instead of copying its list", () => {
    expect(body()).toMatch(/escalate/);
    expect(body()).toContain(
      "Recommended decisions go to an advisor, reserved decisions to the owner",
    );
  });
});

describe("the decision-brief definitions (ADR 0191, plan 18)", () => {
  const body = (role: string) => definitions().get(role) ?? "";
  const found = (role: string) => parseDefinition(body(role));

  it("declares the researcher on Haiku at high", () => {
    expect(found("researcher").model).toBe("claude-haiku-5-5");
    expect(found("researcher").effort).toBe("high");
  });

  it("declares the product lead on Sonnet at high, starting roles through hc and judges through session spawn", () => {
    expect(found("product-lead").model).toBe("claude-sonnet-5-5");
    expect(found("product-lead").effort).toBe("high");
    expect(body("product-lead")).toContain("hc run --bg");
    expect(body("product-lead")).toContain("session spawn --role judge");
    expect(body("product-lead")).toContain("Never edit a file yourself");
  });

  it("declares the challenger on Sonnet at high, never Opus", () => {
    expect(found("challenger").model).toBe("claude-sonnet-5-5");
    expect(found("challenger").effort).toBe("high");
  });

  it.each(["researcher", "challenger"])(
    "%s is read-only: its tools are Read, Grep, Glob and Bash",
    (role) => {
      expect(found(role).tools).toEqual(["Read", "Grep", "Glob", "Bash"]);
    },
  );

  it.each(["researcher", "challenger"])(
    "%s posts only through decision post, never a bare gh comment",
    (role) => {
      expect(body(role)).toContain("The `decision post` command");
      expect(body(role)).toMatch(/never a bare `gh`/);
    },
  );

  it.each(["researcher", "challenger"])(
    "%s states its context and the different-model rule",
    (role) => {
      expect(body(role)).toMatch(/GLOSSARY\.md/);
      expect(body(role)).toMatch(/different model/);
    },
  );

  it.each(["researcher", "challenger"])(
    "%s escalates a door, never downgrades one",
    (role) => {
      expect(body(role)).toMatch(/escalate/);
      expect(body(role)).toMatch(/never downgrade/);
    },
  );

  it("researcher tries a flag, a split, a staged step or a reversible alternative before a one-way question", () => {
    for (const word of ["flag", "split", "staged", "reversible", "tried"]) {
      expect(body("researcher")).toContain(word);
    }
  });

  it("challenger gives a route, which test each part passes, and its strongest counter-argument", () => {
    for (const word of ["route", "counter-argument", "four"]) {
      expect(body("challenger")).toContain(word);
    }
  });
});

describe("the judgment definition", () => {
  const body = () => definitions().get("judgment") ?? "";
  const found = () => parseDefinition(body());

  it("declares Sonnet at high, as the owner directed on #873 (ADR 0121)", () => {
    expect(found().model).toBe("claude-sonnet-5-5");
    expect(found().effort).toBe("high");
  });

  it("is read-only: its tools are Read, Grep, Glob and Bash, with no tool that edits a file", () => {
    expect(found().tools).toEqual(["Read", "Grep", "Glob", "Bash"]);
  });

  it("ends with the fenced plan and names the orchestrator ADR by name instead of copying its plan form", () => {
    expect(body()).toContain("PLAN-JSON");
    expect(body()).toContain("END-PLAN-JSON");
    expect(body()).toContain("The Orchestrator is a tick with judgment panes");
  });

  it("refuses to spawn, edit, merge, label, approve, record an outcome, turn a flag on or answer a reserved decision", () => {
    for (const word of [
      "spawning",
      "editing",
      "merging",
      "labelling",
      "approving",
      "outcome",
      "flag",
      "reserved",
    ]) {
      expect(body()).toContain(word);
    }
  });
});
