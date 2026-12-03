import { describe, expect, it, vi } from "vitest";

vi.mock("./suborg-openbao-proof.live.js", () => ({
  newSuborg: "stub-new",
  readerServiceAccount: "stub-reader",
  suborgNamespace: (name: string) => `stub-namespace-of-${name}`,
  suborgStore: (name: string) => `stub-store-of-${name}`,
}));

import {
  compositionGaps,
  convergeArgs,
  convergeFailure,
} from "./suborg-openbao-compose.live.js";

describe("convergeArgs", () => {
  it("runs the given kore CLI's local up for the named environment", () => {
    expect(convergeArgs("/x/dist/src/cli/cli.js", "local")).toEqual([
      "/x/dist/src/cli/cli.js",
      "local",
      "up",
      "--environment",
      "local",
    ]);
  });

  it("never prunes, purges data or forces: the convergence only adds proof-three", () => {
    const args = convergeArgs("cli.js", "local");
    expect(args).not.toContain("--prune");
    expect(args).not.toContain("--purge-data");
    expect(args).not.toContain("--force");
  });
});

describe("convergeFailure", () => {
  it("names the environment, the exit code, the new suborg and that the convergence inherited this run's lock", () => {
    const message = convergeFailure("local", 1);
    expect(message).toMatch(/kore local up --environment local/);
    expect(message).toMatch(/exited 1/);
    expect(message).toContain("stub-new");
    expect(message).toMatch(/inherited this run's environment lock/);
  });
});

describe("compositionGaps", () => {
  it("names no gap once the new suborg's namespace, reader and store exist", () => {
    expect(
      compositionGaps({
        namespaceFound: true,
        readerFound: true,
        storeFound: true,
      }),
    ).toEqual([]);
  });

  it("names each object the convergence did not compose and #1595 as its owner", () => {
    const gaps = compositionGaps({
      namespaceFound: true,
      readerFound: false,
      storeFound: false,
    });
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toContain("stub-reader");
    expect(gaps[0]).toContain("stub-namespace-of-stub-new");
    expect(gaps[1]).toContain("stub-store-of-stub-new");
    for (const gap of gaps) {
      expect(gap).toMatch(/#1595/);
    }
  });

  it("never tells the operator to converge by hand, which the held lock would block", () => {
    const gaps = compositionGaps({
      namespaceFound: false,
      readerFound: false,
      storeFound: false,
    });
    expect(gaps).toHaveLength(3);
    expect(gaps[0]).toContain("stub-namespace-of-stub-new");
    for (const gap of gaps) {
      expect(gap).not.toMatch(/converge the throwaway copy/);
    }
  });
});
