import { beforeEach, expect, expectTypeOf, test, vi } from "vitest";

const fs = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => fs);
const path = vi.hoisted(() => ({ join: vi.fn() }));
vi.mock("node:path", () => path);

import type { SandboxGrant } from "./sandbox-grant.js";
import { loadSandboxGrants } from "./sandbox-grants-load.js";
import type { Repository } from "./types.js";

const list = "/repo/apps/agent-runtime/src/main/resources/sandbox-grants.yaml";

const grantList = (entry: string) => `grants:\n  made-up-payments:\n${entry}`;

const listHolds = (content: string | Error) => {
  fs.readFile.mockImplementation(async (file: string) => {
    if (file !== list || content instanceof Error) {
      throw content instanceof Error
        ? content
        : Object.assign(new Error("ENOENT: cannot open"), { code: "ENOENT" });
    }
    return content;
  });
};

const load = (on: boolean) =>
  loadSandboxGrants(
    "/repo",
    {
      name: "local",
      provider: "k3d",
      features: { "agent-runtime-grants": on },
      k3d: {
        clusterName: "kore-local",
        serviceCidr: "10.96.0.0/12",
        ports: [],
      },
      sandboxGrantAddresses: { "made-up-payments": "10.96.0.60" },
    },
    { flags: [] },
  );

const refusal = async (content: string) => {
  listHolds(content);
  let grants: SandboxGrant[] | undefined;
  let thrown: unknown;
  try {
    grants = await load(true);
  } catch (error) {
    thrown = error;
  }
  return { grants, thrown };
};

beforeEach(() => {
  path.join.mockReset();
  path.join.mockImplementation((...parts: string[]) => parts.join("/"));
  fs.readFile.mockReset();
  listHolds(grantList(""));
});

test("a sandbox grant names its host, Service port, pod port, fixed address and header", () => {
  expectTypeOf<SandboxGrant>().toEqualTypeOf<{
    name: string;
    host: string;
    port: number;
    podPort: number;
    address: string;
    header: string;
  }>();
});

test("a repository optionally holds the sandbox grants loaded for its environment", () => {
  expectTypeOf<Repository["sandboxGrants"]>().toEqualTypeOf<
    readonly SandboxGrant[] | undefined
  >();
});

test("gives no grant, and reads no file, while agent-runtime-grants is off", async () => {
  expect(await load(false)).toBeUndefined();
  expect(fs.readFile).not.toHaveBeenCalled();
});

test.each([
  [
    "a missing host",
    "    port: 80\n    podPort: 8080\n    header: Authorization\n",
    'holds the host "undefined" in grant made-up-payments',
  ],
  [
    "a missing port",
    "    host: recording-api.kore-credential-provider.svc\n    podPort: 8080\n    header: Authorization\n",
    'holds the port "undefined" in grant made-up-payments',
  ],
  [
    "a malformed host",
    "    host: recording-api.kore-credential-provider\n    port: 80\n    podPort: 8080\n    header: Authorization\n",
    'holds the host "recording-api.kore-credential-provider" in grant made-up-payments',
  ],
  [
    "a wildcard host",
    '    host: "*.kore-credential-provider.svc"\n    port: 80\n    podPort: 8080\n    header: Authorization\n',
    'holds the host "*.kore-credential-provider.svc" in grant made-up-payments',
  ],
  [
    "a bad port",
    "    host: recording-api.kore-credential-provider.svc\n    port: eighty\n    podPort: 8080\n    header: Authorization\n",
    'holds the port "eighty" in grant made-up-payments',
  ],
])("refuses %s, and returns no grant route", async (_, entry, message) => {
  const { grants, thrown } = await refusal(grantList(entry));

  expect(thrown).toBeInstanceOf(Error);
  expect((thrown as Error).message).toContain(message);
  expect((thrown as Error).message).toContain(list);
  expect(grants).toBeUndefined();
});
