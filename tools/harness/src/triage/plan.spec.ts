import { describe, expect, it, vi } from "vitest";
import { blockersIn, planTriage } from "./plan.js";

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
