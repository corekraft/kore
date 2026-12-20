import { describe, expect, it } from "vitest";
import { githubMandateSourceOf } from "./mandate-github.js";
import { TOKEN, sourceWith } from "./mandate-github-support.js";

describe("the GitHub reader of the mandates", () => {
  it("counts the closed and the total tickets of a label", async () => {
    const { source } = sourceWith({
      "is:issue is:closed": {
        status: 200,
        body: {
          data: { closed: { issueCount: 12 }, total: { issueCount: 15 } },
        },
      },
    });

    expect(await source.issueCount("tier:now-1")).toEqual({
      closed: 12,
      total: 15,
    });
  });

  it("answers unknown when GitHub refuses the search", async () => {
    const { source } = sourceWith({
      "is:issue is:closed": { status: 403, body: { message: "rate limited" } },
    });

    expect(await source.issueCount("tier:now-1")).toBeNull();
  });

  it("answers unknown when the network fails", async () => {
    const source = githubMandateSourceOf({
      token: TOKEN,
      fetch: async () => {
        throw new Error("connection reset");
      },
    });

    expect(await source.openPulls("product-identity")).toBeNull();
  });

  it("reports a label that the repository does not have", async () => {
    const { source } = sourceWith({
      "/labels/": { status: 404 },
    });

    expect(await source.hasLabel("product-identity")).toBe(false);
  });

  it("reports a label that the repository has", async () => {
    const { source } = sourceWith({
      "/labels/": { status: 200, body: { name: "product-identity" } },
    });

    expect(await source.hasLabel("product-identity")).toBe(true);
  });
});

describe("the reads of heads and the token", () => {
  it("reads the head of a branch of another repository", async () => {
    const { source, requested } = sourceWith({
      "/repos/corekraft/undercurrent/commits/main": {
        status: 200,
        body: { sha: "c".repeat(40) },
      },
    });

    expect(await source.branchHead("corekraft/undercurrent", "main")).toBe(
      "c".repeat(40),
    );
    expect(requested[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("keeps the token out of every address it reads", async () => {
    const { source, requested } = sourceWith({
      "is:issue is:closed": {
        status: 200,
        body: { data: { closed: { issueCount: 1 }, total: { issueCount: 1 } } },
      },
    });

    await source.issueCount("tier:now-1");

    expect(requested.every((call) => !call.url.includes(TOKEN))).toBe(true);
  });
});
