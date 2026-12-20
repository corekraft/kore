import { describe, expect, it, vi } from "vitest";
import { blockersIn, missingKinds, planTriage } from "./plan.js";

vi.mock("../plan/index.js", () => ({ SHAPES: ["decision", "impl"] }));

const issue = (labels: string[], body = "") => ({
  number: 5,
  title: "t",
  body,
  labels: ["needs-triage", ...labels],
});

describe("planning one issue's triage", () => {
  it("moves an issue with one shape and one product label to ready-for-agent", () => {
    const plan = planTriage(
      issue(["shape:impl", "product-factory"]),
      undefined,
    );

    expect(plan.outcome).toBe("ready-for-agent");
    expect(plan.add).toEqual(["ready-for-agent"]);
    expect(plan.remove).toEqual(["needs-triage"]);
    expect(plan.message).toContain("shape:impl");
    expect(plan.message).toContain("product-factory");
  });

  it("sets the shape label the body's Shape line names when no label does", () => {
    const plan = planTriage(
      issue(["product-factory"], "x\n**Shape:** impl\n"),
      undefined,
    );

    expect(plan.add).toEqual(["shape:impl", "ready-for-agent"]);
  });

  it("sends an issue in a reserved category to the owner, never to an agent", () => {
    const plan = planTriage(
      issue(["shape:impl", "product-factory", "ready-for-agent"]),
      "destruction",
    );

    expect(plan.outcome).toBe("ready-for-human");
    expect(plan.add).toEqual(["ready-for-human"]);
    expect(plan.remove).toEqual(["needs-triage", "ready-for-agent"]);
    expect(plan.message).toContain(
      "matches the reserved category `destruction`",
    );
    expect(plan.message).not.toContain("hard limit");
  });

  it("sends a reserved issue to the owner even with no shape or product", () => {
    expect(planTriage(issue([]), "credentials").outcome).toBe(
      "ready-for-human",
    );
  });

  it("keeps an issue already ready-for-human away from agents", () => {
    const plan = planTriage(
      issue(["shape:impl", "product-factory", "ready-for-human"]),
      undefined,
    );

    expect(plan.outcome).toBe("ready-for-human");
    expect(plan.add).toEqual([]);
    expect(plan.remove).toEqual(["needs-triage"]);
  });

  it.each([
    [[], "no shape label", "no product label"],
    [["shape:impl"], "no product label"],
    [["product-factory"], "no shape label"],
    [["shape:impl", "shape:decision", "product-factory"], "2 shape labels"],
    [["shape:impl", "product-a", "product-b"], "2 product labels"],
    [["shape:impl", "product-a", "needs-info"], "needs-info"],
    [["shape:impl", "product-a", "wontfix"], "wontfix"],
  ])("leaves an issue labelled %j and says why", (labels, ...reasons) => {
    const plan = planTriage(issue(labels), undefined);

    expect(plan.outcome).toBe("left");
    expect(plan.add).toEqual([]);
    expect(plan.remove).toEqual([]);
    for (const reason of reasons) {
      expect(plan.message).toContain(reason);
    }
  });
});

describe("planning an issue that must stay in triage", () => {
  it("does not release an issue a rejected decision sent back to triage", () => {
    const plan = planTriage(
      issue(["shape:impl", "product-a"]),
      undefined,
      true,
    );

    expect(plan.outcome).toBe("left");
    expect(plan.add).toEqual([]);
    expect(plan.message).toContain("rejected decision");
    expect(plan.message).toContain(
      "remove needs-triage and add ready-for-agent by hand",
    );
  });

  it("does not take a Shape line that names no known shape", () => {
    const plan = planTriage(
      issue(["product-a"], "**Shape:** banana"),
      undefined,
    );

    expect(plan.outcome).toBe("left");
  });
});

describe("the blocked-by edges an issue states", () => {
  it("reads each number on a Blocked by line, once", () => {
    expect(
      blockersIn("a\nBlocked by: #7, #9\n**Blocked by:** #7 and #11\n"),
    ).toEqual([7, 9, 11]);
  });

  it("reads no edge from a number mentioned elsewhere", () => {
    expect(
      blockersIn("See #7. This is not blocked by: #8\nBlocked by: none"),
    ).toEqual([]);
  });
});

describe("which issues a triage session is asked about", () => {
  const lacking = (labels: string[], body = "B") => ({
    number: 5,
    title: "T",
    body,
    labels: ["needs-triage", ...labels],
  });

  it.each([
    ["neither label", lacking([]), ["shape", "product"]],
    ["no product", lacking(["shape:impl"]), ["product"]],
    ["no shape", lacking(["product-factory"]), ["shape"]],
    ["a shape on its body line", lacking([], "**Shape:** impl"), ["product"]],
    ["both", lacking(["shape:impl", "product-factory"]), []],
    ["two shapes", lacking(["shape:impl", "shape:decision"]), []],
    ["two products", lacking(["product-cli", "product-factory"]), []],
    ["a held label", lacking(["needs-info"]), []],
  ])("names what is missing from an issue with %s", (_name, given, kinds) => {
    expect(missingKinds(given, undefined, false)).toEqual(kinds);
  });

  it("asks nothing about a reserved issue, an owner's issue or a rejected one", () => {
    expect(missingKinds(lacking([]), "destruction", false)).toEqual([]);
    expect(
      missingKinds(lacking(["ready-for-human"]), undefined, false),
    ).toEqual([]);
    expect(missingKinds(lacking([]), undefined, true)).toEqual([]);
  });

  it("counts proposed labels as present and adds them", () => {
    const plan = planTriage(lacking([]), undefined, false, [
      "shape:impl",
      "product-factory",
    ]);

    expect(plan.outcome).toBe("ready-for-agent");
    expect(plan.add).toEqual([
      "shape:impl",
      "product-factory",
      "ready-for-agent",
    ]);
    expect(plan.message).toContain("shape:impl and product-factory");
  });
});

describe("planning a reserved issue under the charter matcher", () => {
  it("names the hard limit that matched, not the reserved category", () => {
    const plan = planTriage(
      issue(["shape:impl", "product-factory"]),
      "destruction",
      false,
      [],
      true,
    );

    expect(plan.outcome).toBe("ready-for-human");
    expect(plan.message).toContain("matches the hard limit `destruction`");
    expect(plan.message).not.toContain("reserved");
  });

  it("names a secret path as a secret path", () => {
    const plan = planTriage(issue([]), "secret-path", false, [], true);

    expect(plan.outcome).toBe("ready-for-human");
    expect(plan.message).toContain("names a secret path");
  });

  it("keeps the reserved wording when the charter matcher is off", () => {
    const plan = planTriage(issue([]), "secret-path", false, [], false);

    expect(plan.message).toContain(
      "matches the reserved category `secret-path`",
    );
  });
});

describe("planning an issue under the Capability check", () => {
  const known = new Map([["alpha", new Set(["one", "two"])]]);
  const NO_LINE =
    "No Capability line. Add one line: Capability: <domain>/<slug>. Example: Capability: factory/capability-line.";
  const READY = "Triage moved this issue to ready-for-agent";
  const LABELS = ["shape:impl", "product-factory"];

  function checked(body: string, labels = LABELS, reserved?: string) {
    return planTriage(issue(labels, body), reserved, false, [], false, {
      on: true,
      known,
    });
  }

  it("takes an issue with no line as before when no capability is given", () => {
    const plan = planTriage(issue(LABELS), undefined);

    expect(plan.outcome).toBe("ready-for-agent");
  });

  it("takes an issue with no line as before when the check is off", () => {
    const plan = planTriage(issue(LABELS), undefined, false, [], false, {
      on: false,
      known,
    });

    expect(plan.outcome).toBe("ready-for-agent");
  });

  it("moves an issue with a valid Capability line to ready-for-agent", () => {
    const plan = checked("Intro.\n\nCapability: alpha/one");

    expect(plan.outcome).toBe("ready-for-agent");
    expect(plan.message.startsWith(READY)).toBe(true);
  });

  it("keeps an issue with no Capability line in triage and names the line to add", () => {
    const plan = checked("");

    expect(plan.outcome).toBe("left");
    expect(plan.add).toEqual([]);
    expect(plan.remove).toEqual([]);
    expect(plan.message).toBe(
      `Triage could not triage this issue, so it keeps needs-triage: its Capability line is not valid: ${NO_LINE}`,
    );
  });

  it("keeps an issue whose Capability line names an unknown slug, and lists the slugs", () => {
    const plan = checked("Intro.\n\nCapability: alpha/nope");

    expect(plan.outcome).toBe("left");
    expect(plan.add).toEqual([]);
    expect(plan.message).toBe(
      "Triage could not triage this issue, so it keeps needs-triage: its Capability line is not valid: Unknown capability alpha/nope. The capabilities of alpha are: one, two. Use one of them, or add the entry to docs/domains/alpha/CAPABILITIES.md at state decided.",
    );
  });

  it("gives the missing shape and the missing line as two reasons in one message", () => {
    const plan = checked("", ["product-factory"]);

    expect(plan.outcome).toBe("left");
    expect(plan.message).toBe(
      `Triage could not triage this issue, so it keeps needs-triage: it has no shape label; its Capability line is not valid: ${NO_LINE}`,
    );
  });

  it("sends a reserved issue to the owner whether or not its Capability line is valid", () => {
    const plan = checked("", LABELS, "destruction");

    expect(plan.outcome).toBe("ready-for-human");
    expect(plan.message).not.toContain("Capability");
  });
});
