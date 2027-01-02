import { describe, expect, it } from "vitest";
import {
  WeakerCheck,
  type Side,
  type WeakerPorts,
  type WeakerReport,
} from "./weaker.js";

const CHECK = ".github/workflows/check.yml";

function fakePorts(
  main: Record<string, string>,
  head: Record<string, string>,
): WeakerPorts {
  const files: Record<Side, Record<string, string>> = { main, head };
  return {
    paths: async () => [
      ...new Set([...Object.keys(main), ...Object.keys(head)]),
    ],
    read: async (side: Side, path: string) => files[side][path],
  };
}

const judge = (
  main: Record<string, string>,
  head: Record<string, string>,
): Promise<WeakerReport> => new WeakerCheck(fakePorts(main, head)).run();

describe("the check reads only workflow files", () => {
  it("passes with the workflow listed alone when nothing changes", async () => {
    const files = { [CHECK]: "jobs: {}\n", "docs/index.md": "text" };
    const report = await judge(files, files);
    expect(report).toEqual({
      verdict: "passes",
      checked: [CHECK],
      findings: [],
    });
  });
});
