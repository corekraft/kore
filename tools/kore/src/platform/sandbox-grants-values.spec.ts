import { expect, test } from "vitest";
import type { Repository } from "../config/index.js";
import { sandboxGrantsHelmArgs } from "./sandbox-grants-values.js";

const substrate = "kore-agent-substrate";
const grant = {
  name: "made-up-payments",
  host: "made-up-payments.kore-credential-provider.svc",
  port: 80,
  podPort: 8080,
  address: "10.96.0.60",
  header: "Authorization",
};
const prod = { name: "prod" } as Repository["environment"];
const local = { name: "local" } as Repository["environment"];

test("passes the host, Service port, pod port and fixed address of each grant to the egress gateway, never the header", () => {
  expect(
    sandboxGrantsHelmArgs(
      {
        environment: local,
        sandboxGrants: [grant],
      },
      substrate,
    ),
  ).toEqual([
    "--set-json",
    'egress.grants=[{"host":"made-up-payments.kore-credential-provider.svc","port":80,"podPort":8080,"address":"10.96.0.60"}]',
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
        environment: local,
        sandboxGrants: [grant],
      },
      "kore-agent-substrate-pools",
    ),
  ).toEqual([]);
});

test("refuses a grant in prod, and says how to turn it off", () => {
  expect(() =>
    sandboxGrantsHelmArgs(
      { environment: prod, sandboxGrants: [grant] },
      substrate,
    ),
  ).toThrow(
    "The grant made-up-payments cannot render in prod. Turn agent-runtime-grants off in prod, or take the grant out of sandbox-grants.yaml.",
  );
});

test("passes an empty grant list in prod, as before, while agent-runtime-grants is off", () => {
  expect(
    sandboxGrantsHelmArgs({ environment: prod, sandboxGrants: [] }, substrate),
  ).toEqual(["--set-json", "egress.grants=[]"]);
});
