import { describe, expect, it } from "vitest";
import { buildWorkGraph } from "./graph.js";
import { issue } from "./graph-support.js";

describe("buildWorkGraph node shape and product", () => {
  it("reads the shape from its shape:* label, or none when it has none", () => {
    const graph = buildWorkGraph([
      issue({ number: 1, labels: ["shape:contract"] }),
      issue({ number: 2 }),
    ]);
    expect(graph.nodes.get(1)?.shape).toBe("contract");
    expect(graph.nodes.get(2)?.shape).toBeUndefined();
  });

  it("refuses a shape label it does not know, naming the label", () => {
    expect(() =>
      buildWorkGraph([issue({ number: 1, labels: ["shape:proof"] })]),
    ).toThrow(/shape:proof/);
  });

  it("refuses a ticket that carries two shape labels, naming the ticket", () => {
    expect(() =>
      buildWorkGraph([
        issue({ number: 7, labels: ["shape:impl", "shape:contract"] }),
      ]),
    ).toThrow(/#7/);
  });

  it("reads the product from its product-* label, or none when it has none", () => {
    const graph = buildWorkGraph([
      issue({ number: 1, labels: ["product-backup"] }),
      issue({ number: 2, labels: ["horizon:then"] }),
    ]);
    expect(graph.nodes.get(1)?.product).toBe("backup");
    expect(graph.nodes.get(2)?.product).toBeUndefined();
  });

  it("refuses a ticket that carries two product labels, naming the ticket", () => {
    expect(() =>
      buildWorkGraph([
        issue({ number: 4, labels: ["product-backup", "product-domains"] }),
      ]),
    ).toThrow(/#4/);
  });
});

describe("buildWorkGraph node owner action and identity", () => {
  it("marks an owner action by its ready-for-human label", () => {
    const graph = buildWorkGraph([
      issue({ number: 1, labels: ["ready-for-human"] }),
      issue({ number: 2, labels: ["ready-for-agent"] }),
    ]);
    expect(graph.nodes.get(1)?.ownerAction).toBe(true);
    expect(graph.nodes.get(2)?.ownerAction).toBe(false);
  });

  it("carries the issue number and state through", () => {
    const graph = buildWorkGraph([issue({ number: 9, state: "closed" })]);
    expect(graph.nodes.get(9)).toEqual(
      expect.objectContaining({ number: 9, state: "closed" }),
    );
  });
});
