import { expect, test } from "vitest";
import { sandboxEgressHelmArgs } from "./sandbox-egress-values.js";

const substrate = "kore-agent-substrate";

test("passes the hosts that the repository loaded to the egress gateway", () => {
  expect(
    sandboxEgressHelmArgs(
      { sandboxEgressHosts: ["one.test", "two.test"] },
      substrate,
    ),
  ).toEqual(["--set-json", 'egress.hosts=["one.test","two.test"]']);
});

test("passes an empty list while no host is loaded, so no values file of an environment can name one", () => {
  expect(sandboxEgressHelmArgs({}, substrate)).toEqual([
    "--set-json",
    "egress.hosts=[]",
  ]);
});

test("adds no value to another component", () => {
  expect(
    sandboxEgressHelmArgs(
      { sandboxEgressHosts: ["one.test"] },
      "kore-agent-substrate-pools",
    ),
  ).toEqual([]);
});
