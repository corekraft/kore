import { beforeEach, expect, test, vi } from "vitest";

const fs = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => fs);
const path = vi.hoisted(() => ({ join: vi.fn() }));
vi.mock("node:path", () => path);

import { loadSandboxGrants } from "./sandbox-grants-load.js";

const list = "/repo/apps/agent-runtime/src/main/resources/sandbox-grants.yaml";
const valid = `grants:
  made-up-payments:
    host: made-up-payments.kore-credential-provider.svc
    port: 80
    podPort: 8080
    address: 10.96.0.60
    header: Authorization
`;

const failure = (code: string) =>
  Object.assign(new Error(`${code}: cannot open`), { code });

const listHolds = (content: string | Error) => {
  fs.readFile.mockImplementation(async (file: string) => {
    if (file !== list || content instanceof Error) {
      throw content instanceof Error ? content : failure("ENOENT");
    }
    return content;
  });
};

const load = (on: boolean) =>
  loadSandboxGrants("/repo", {
    features: { "agent-runtime-grants": on },
  });

beforeEach(() => {
  path.join.mockReset();
  path.join.mockImplementation((...parts: string[]) => parts.join("/"));
  fs.readFile.mockReset();
  listHolds(valid);
});

test("gives the grant host, Service port, pod port, fixed address and header while agent-runtime-grants is on", async () => {
  expect(await load(true)).toEqual([
    {
      name: "made-up-payments",
      host: "made-up-payments.kore-credential-provider.svc",
      port: 80,
      podPort: 8080,
      address: "10.96.0.60",
      header: "Authorization",
    },
  ]);
});

test.each([
  ["is off", { features: { "agent-runtime-grants": false } }],
  ["is not declared", { features: {} }],
])(
  "gives no grant, and reads no file, while agent-runtime-grants %s",
  async (_, environment) => {
    expect(await loadSandboxGrants("/repo", environment)).toBeUndefined();
    expect(fs.readFile).not.toHaveBeenCalled();
  },
);

test.each([
  ["is missing", failure("ENOENT")],
  ["cannot be read", failure("EACCES")],
  ["is no YAML", "grants: ["],
  ["has no grants map", "other: {}\n"],
  ["names no grant", "grants: {}\n"],
])("refuses a grant list that %s, and names the file", async (_, content) => {
  listHolds(content);

  await expect(load(true)).rejects.toThrow(list);
});

test.each([["Bad_Name"], ["a.b"]])(
  "refuses the grant name %s, and names it",
  async (name) => {
    listHolds(
      `grants:\n  ${name}:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n    address: 10.96.0.60\n    header: Authorization\n`,
    );

    await expect(load(true)).rejects.toThrow(`"${name}"`);
  },
);

test.each([
  "made-up-payments.kore-credential-provider.svc.cluster.local",
  "made-up-payments.kore-credential-provider.svc.",
  "made-up-payments.kore-credential-provider.svc:80",
  "10.96.0.10",
  "Recording-api.kore-credential-provider.svc",
  "made-up-payments.kore-credential-provider",
])("refuses the grant host %s, and names it", async (host) => {
  listHolds(
    `grants:\n  made-up-payments:\n    host: ${host}\n    port: 80\n    header: Authorization\n`,
  );

  await expect(load(true)).rejects.toThrow(`holds the host "${host}"`);
});

test.each(["0", "65536", "80.5", "eighty", "true"])(
  "refuses the grant port %s, and names it",
  async (port) => {
    listHolds(
      `grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: ${port}\n    podPort: 8080\n    address: 10.96.0.60\n    header: Authorization\n`,
    );

    await expect(load(true)).rejects.toThrow(`holds the port "${port}"`);
  },
);

test.each(["0", "65536", "80.5", "eighty", "true"])(
  "refuses the pod port %s, and names it",
  async (podPort) => {
    listHolds(
      `grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    podPort: ${podPort}\n    address: 10.96.0.60\n    header: Authorization\n`,
    );

    await expect(load(true)).rejects.toThrow(
      `holds the pod port "${podPort}" in grant made-up-payments`,
    );
  },
);

test("refuses a grant with no pod port, and names the grant", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    address: 10.96.0.60\n    header: Authorization\n",
  );

  await expect(load(true)).rejects.toThrow(
    'holds the pod port "undefined" in grant made-up-payments',
  );
});

test.each([
  "10.96.0",
  "10.96.0.256",
  "10.96.0.60/32",
  "made-up-payments.kore-credential-provider.svc",
  "ten.ninety.six.sixty",
])("refuses the address %s, and names it", async (address) => {
  listHolds(
    `grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n    address: ${address}\n    header: Authorization\n`,
  );

  await expect(load(true)).rejects.toThrow(
    `holds the address "${address}" in grant made-up-payments`,
  );
});

test.each(["127.0.0.1", "127.0.53.7", "169.254.169.254", "169.254.0.1"])(
  "refuses the loopback or link-local address %s of a grant, and names it",
  async (address) => {
    listHolds(
      `grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n    address: ${address}\n    header: Authorization\n`,
    );

    await expect(load(true)).rejects.toThrow(
      `holds the address "${address}" in grant made-up-payments, which is a loopback or link-local address`,
    );
  },
);

test("refuses a wildcard host of a grant, and names it", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: '*.kore-credential-provider.svc'\n    port: 80\n    podPort: 8080\n    address: 10.96.0.60\n    header: Authorization\n",
  );

  await expect(load(true)).rejects.toThrow(
    'holds the host "*.kore-credential-provider.svc"',
  );
});

test("refuses a grant with no address, and names the grant", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n    header: Authorization\n",
  );

  await expect(load(true)).rejects.toThrow(
    'holds the address "undefined" in grant made-up-payments',
  );
});

test("refuses a grant with no header, and names the grant", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n    address: 10.96.0.60\n",
  );

  await expect(load(true)).rejects.toThrow(
    'holds the header "undefined" in grant made-up-payments',
  );
});
