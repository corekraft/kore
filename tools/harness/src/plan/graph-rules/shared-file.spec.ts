import { describe, expect, it } from "vitest";
import { graphOf, link, ticket } from "./rule-fixtures.js";
import { sharedFileFindings } from "./shared-file.js";

const CORE = "tools/harness/src/plan/graph-rules/index.ts";
const RULES_DIR = "tools/harness/src/plan/graph-rules/";

describe("shared file rule: two unblocked open tickets that share a file need an edge", () => {
  it("names two unblocked open tickets that share a file with no edge between them", () => {
    const found = sharedFileFindings(
      graphOf(
        [ticket(10, { files: [CORE] }), ticket(11, { files: [CORE] })],
        [],
      ),
    );
    expect(found).toEqual([
      expect.objectContaining({
        rule: "shared-file",
        severity: "error",
        issue: 10,
      }),
    ]);
    expect(found[0]?.message).toContain("#10 touches");
    expect(found[0]?.message).toContain("#11 touches");
    expect(found[0]?.message).toContain(CORE);
    expect(found[0]?.fix).toContain("edge:hot-file");
  });

  it("passes two such tickets once a blocked-by link joins them, whichever one blocks the other", () => {
    const files = [CORE];
    expect(
      sharedFileFindings(
        graphOf(
          [ticket(10, { files }), ticket(11, { files })],
          [link(10, 11, "needed-to-build", true)],
        ),
      ),
    ).toEqual([]);
    expect(
      sharedFileFindings(
        graphOf(
          [ticket(10, { files }), ticket(11, { files })],
          [link(11, 10, "needed-to-build", true)],
        ),
      ),
    ).toEqual([]);
  });

  it("passes two different files in the same directory, which share no path", () => {
    expect(
      sharedFileFindings(
        graphOf(
          [
            ticket(10, { files: [CORE] }),
            ticket(11, {
              files: [`${RULES_DIR}owner-action.ts`],
            }),
          ],
          [],
        ),
      ),
    ).toEqual([]);
  });

  it("passes tickets that name no files, since they share nothing", () => {
    expect(sharedFileFindings(graphOf([ticket(10), ticket(11)], []))).toEqual(
      [],
    );
  });
});

describe("shared file rule: a path inside another ticket's directory counts as shared", () => {
  it("names a ticket whose path sits inside another ticket's directory", () => {
    const found = sharedFileFindings(
      graphOf(
        [ticket(10, { files: [RULES_DIR] }), ticket(11, { files: [CORE] })],
        [],
      ),
    );
    expect(found).toEqual([expect.objectContaining({ issue: 10 })]);
    expect(found[0]?.message).toContain(`${RULES_DIR} and`);
  });

  it("treats a directory listed without its trailing slash as the directory it names", () => {
    const found = sharedFileFindings(
      graphOf(
        [
          ticket(10, { files: ["tools/harness/src/plan/graph-rules"] }),
          ticket(11, { files: [CORE] }),
        ],
        [],
      ),
    );
    expect(found).toEqual([expect.objectContaining({ issue: 10 })]);
  });

  it("passes two paths that only share a name prefix, since neither is inside the other", () => {
    expect(
      sharedFileFindings(
        graphOf(
          [
            ticket(10, { files: ["tools/harness/src/plan/graph-rules"] }),
            ticket(11, {
              files: ["tools/harness/src/plan/graph-rules-extra/index.ts"],
            }),
          ],
          [],
        ),
      ),
    ).toEqual([]);
  });
});

describe("shared file rule: only unblocked open tickets are compared", () => {
  it("leaves out a ticket that an open ticket blocks, since it is not unblocked", () => {
    const files = [CORE];
    expect(
      sharedFileFindings(
        graphOf(
          [ticket(10, { files }), ticket(11, { files }), ticket(12)],
          [link(12, 10)],
        ),
      ),
    ).toEqual([]);
  });

  it("counts a closed blocker as no blocker, so the ticket it blocks is unblocked", () => {
    const files = [CORE];
    expect(
      sharedFileFindings(
        graphOf(
          [
            ticket(10, { files }),
            ticket(11, { files }),
            ticket(12, { state: "closed" }),
          ],
          [link(12, 10)],
        ),
      ),
    ).toEqual([expect.objectContaining({ issue: 10 })]);
  });

  it("ignores a closed ticket, since it is done and touches nothing new", () => {
    const files = [CORE];
    expect(
      sharedFileFindings(
        graphOf(
          [ticket(10, { files, state: "closed" }), ticket(11, { files })],
          [],
        ),
      ),
    ).toEqual([]);
  });

  it("names each unlinked pair once, from its lower issue", () => {
    const files = [CORE];
    const found = sharedFileFindings(
      graphOf(
        [ticket(10, { files }), ticket(11, { files }), ticket(12, { files })],
        [],
      ),
    );
    expect(found.map((finding) => finding.issue)).toEqual([10, 10, 11]);
    expect(found[0]?.message).toContain("#10 touches");
    expect(found[0]?.message).toContain("#11 touches");
    expect(found[1]?.message).toContain("#12 touches");
    expect(found[2]?.message).toContain("#11 touches");
    expect(found[2]?.message).toContain("#12 touches");
  });
});

describe("shared file rule: the advice never asks for a link the cross-product rule refuses", () => {
  it("gives a cross-product pair no hot-file advice, and routes the file through one product or a contract", () => {
    const found = sharedFileFindings(
      graphOf(
        [
          ticket(10, { files: [CORE], product: "a" }),
          ticket(11, { files: [CORE], product: "b" }),
        ],
        [],
      ),
    );
    expect(found).toEqual([expect.objectContaining({ issue: 10 })]);
    expect(found[0]?.fix).not.toContain("edge:hot-file");
    expect(found[0]?.fix).not.toContain("Add a blocked-by link");
    expect(found[0]?.fix).toContain(
      "give the shared file to one of the two products",
    );
    expect(found[0]?.fix).toContain("shape:contract");
  });

  it("keeps the hot-file advice for a same-product pair, since that link is legal", () => {
    const found = sharedFileFindings(
      graphOf(
        [
          ticket(10, { files: [CORE], product: "a" }),
          ticket(11, { files: [CORE], product: "a" }),
        ],
        [],
      ),
    );
    expect(found[0]?.fix).toContain("edge:hot-file");
  });

  it("keeps the hot-file advice when a product is unlabelled, since the cross-product rule skips that pair", () => {
    const found = sharedFileFindings(
      graphOf(
        [
          ticket(10, { files: [CORE] }),
          ticket(11, { files: [CORE], product: "b" }),
        ],
        [],
      ),
    );
    expect(found[0]?.fix).toContain("edge:hot-file");
  });
});
