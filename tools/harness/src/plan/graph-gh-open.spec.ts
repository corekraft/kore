import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readGraphIssues } from "./graph-gh.js";
import { readOpenGraph } from "./graph-open.js";

vi.mock("./graph-open.js", () => ({ readOpenGraph: vi.fn() }));

const REPO = "corekraft/kore";

describe("readGraphIssues open selection", () => {
  it("hands the whole open read to the GraphQL reader, and makes no REST call itself", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    vi.mocked(readOpenGraph).mockResolvedValueOnce([]);
    expect(await readGraphIssues(runner, REPO, { kind: "open" })).toEqual([]);
    expect(readOpenGraph).toHaveBeenCalledWith(runner, REPO);
    expect(run).not.toHaveBeenCalled();
  });
});
