import { describe, expect, it } from "vitest";
import { crossProductFindings } from "./cross-product.js";
import { graphOf, link, ticket } from "./rule-fixtures.js";

describe("cross-product rule: an implementation's build edge fails across products", () => {
  it("names an implementation blocked by another product's implementation, and says to route it through a contract", () => {
    const found = crossProductFindings(
      graphOf(
        [
          ticket(1, { shape: "impl", product: "a" }),
          ticket(2, { shape: "impl", product: "b" }),
        ],
        [link(2, 1)],
      ),
    );
    expect(found).toEqual([
      expect.objectContaining({
        rule: "cross-product",
        severity: "error",
        issue: 1,
      }),
    ]);
    expect(found[0]?.message).toContain("#1 (product a)");
    expect(found[0]?.message).toContain("#2 (product b)");
    expect(found[0]?.fix).toContain("contract");
  });

  it("names an implementation blocked by another product's live proof", () => {
    const found = crossProductFindings(
      graphOf(
        [
          ticket(1, { shape: "impl", product: "a" }),
          ticket(2, { shape: "live-proof", product: "b" }),
        ],
        [link(2, 1, "needed-to-prove")],
      ),
    );
    expect(found).toEqual([expect.objectContaining({ issue: 1 })]);
    expect(found[0]?.message).toContain("a live proof");
  });

  it("names an implementation blocked by another product's owner action", () => {
    const found = crossProductFindings(
      graphOf(
        [
          ticket(1, { shape: "impl", product: "a" }),
          ticket(2, { product: "b", ownerAction: true }),
        ],
        [link(2, 1)],
      ),
    );
    expect(found).toEqual([expect.objectContaining({ issue: 1 })]);
    expect(found[0]?.message).toContain("an owner action");
  });
});

describe("cross-product rule: a hot-file link is legal only inside one product", () => {
  it("names a hot-file link that crosses products even when the blocker is a contract, since that link is legal only inside one product", () => {
    const found = crossProductFindings(
      graphOf(
        [
          ticket(1, { shape: "impl", product: "a" }),
          ticket(2, { shape: "contract", product: "b" }),
        ],
        [link(2, 1, "needed-to-build", true)],
      ),
    );
    expect(found).toEqual([expect.objectContaining({ issue: 1 })]);
    expect(found[0]?.message).toContain("edge:hot-file");
    expect(found[0]?.fix).toContain("edge:hot-file");
  });

  it("names a hot-file link that crosses products into a ticket that is not an implementation", () => {
    const found = crossProductFindings(
      graphOf(
        [
          ticket(1, { shape: "live-proof", product: "a" }),
          ticket(2, { shape: "contract", product: "b" }),
        ],
        [link(2, 1, "needed-to-prove", true)],
      ),
    );
    expect(found).toEqual([expect.objectContaining({ issue: 1 })]);
    expect(found[0]?.message).toContain("edge:hot-file");
  });
});

describe("cross-product rule: edges that stay legal", () => {
  it("passes an implementation blocked only by another product's contract", () => {
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "impl", product: "a" }),
            ticket(2, { shape: "contract", product: "b" }),
          ],
          [link(2, 1)],
        ),
      ),
    ).toEqual([]);
  });

  it("passes a legal same-product hot-file edge between two implementations", () => {
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "impl", product: "a" }),
            ticket(2, { shape: "impl", product: "a" }),
          ],
          [link(2, 1, "needed-to-build", true)],
        ),
      ),
    ).toEqual([]);
  });

  it("passes an implementation blocked by its own product's live proof or owner action", () => {
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "impl", product: "a" }),
            ticket(2, { shape: "live-proof", product: "a" }),
            ticket(3, { product: "a", ownerAction: true }),
          ],
          [link(2, 1, "needed-to-prove"), link(3, 1)],
        ),
      ),
    ).toEqual([]);
  });

  it("passes an owner-action decision of another product, since a decision is filed in place of an owner action", () => {
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "impl", product: "a" }),
            ticket(2, { shape: "decision", product: "b", ownerAction: true }),
          ],
          [link(2, 1)],
        ),
      ),
    ).toEqual([]);
  });
});

describe("cross-product rule: what it leaves alone", () => {
  it("skips an edge when either side has no product label, until the labelling pass", () => {
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "impl" }),
            ticket(2, { shape: "impl", product: "b" }),
          ],
          [link(2, 1)],
        ),
      ),
    ).toEqual([]);
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "impl", product: "a" }),
            ticket(2, { shape: "impl" }),
          ],
          [link(2, 1)],
        ),
      ),
    ).toEqual([]);
  });

  it("leaves a closed implementation alone, since it is done", () => {
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "impl", product: "a", state: "closed" }),
            ticket(2, { shape: "impl", product: "b" }),
          ],
          [link(2, 1)],
        ),
      ),
    ).toEqual([]);
  });

  it("reads implementations only: a live proof blocked by another product's implementation is not this rule's", () => {
    expect(
      crossProductFindings(
        graphOf(
          [
            ticket(1, { shape: "live-proof", product: "a" }),
            ticket(2, { shape: "impl", product: "b" }),
          ],
          [link(2, 1, "needed-to-prove")],
        ),
      ),
    ).toEqual([]);
  });
});
