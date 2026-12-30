import { expect, test } from "vitest";
import { sandboxGrantsHelmArgs } from "./sandbox-grants-values.js";

const substrate = "kore-agent-substrate";

test("passes the host, Service port, pod port and fixed address of each grant to the egress gateway, never the header", () => {
  expect(
    sandboxGrantsHelmArgs(
      {
        sandboxGrants: [
          {
            name: "made-up-payments",
            host: "recording-api.kore-credential-provider.svc",
            port: 80,
            podPort: 8080,
            address: "10.96.0.60",
            header: "Authorization",
          },
        ],
      },
      substrate,
    ),
  ).toEqual([
    "--set-json",
    'egress.grants=[{"host":"recording-api.kore-credential-provider.svc","port":80,"podPort":8080,"address":"10.96.0.60"}]',
  ]);
});

test("passes an empty grant list while no grant is loaded, so no values file of an environment can name one", () => {
  expect(sandboxGrantsHelmArgs({}, substrate)).toEqual([
    "--set-json",
    "egress.grants=[]",
  ]);
});

test("adds no value to another component", () => {
  expect(
    sandboxGrantsHelmArgs(
      {
        sandboxGrants: [
          {
            name: "made-up-payments",
            host: "recording-api.kore-credential-provider.svc",
            port: 80,
            podPort: 8080,
            address: "10.96.0.60",
            header: "Authorization",
          },
        ],
      },
      "kore-agent-substrate-pools",
    ),
  ).toEqual([]);
});
