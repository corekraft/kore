import { beforeEach, expect, test, vi } from "vitest";

const fs = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => fs);
const path = vi.hoisted(() => ({ join: vi.fn() }));
vi.mock("node:path", () => path);

import { loadSandboxGrants } from "./sandbox-grants-load.js";
import type { FlagManifest } from "./types.js";

const noFlags: FlagManifest = { flags: [] };

const list = "/repo/apps/agent-runtime/src/main/resources/sandbox-grants.yaml";
const valid = `grants:
  made-up-payments:
    host: recording-api.kore-credential-provider.svc
    port: 80
    podPort: 8080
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

const localWith = (
  addresses: Record<string, string> | undefined = {
    "made-up-payments": "10.96.0.60",
  },
  on = true,
) => ({
  name: "local",
  features: { "agent-runtime-grants": on },
  k3d: { clusterName: "kore-local", serviceCidr: "10.96.0.0/12", ports: [] },
  sandboxGrantAddresses: addresses,
});

const managedWith = (addresses: Record<string, string>) => ({
  name: "nonprod",
  features: { "agent-runtime-grants": true },
  cluster: {
    profile: "managed",
    kubernetesVersion: "1.30",
    driver: "kvm",
    containerRuntime: "containerd",
    cpus: 2,
    memoryMB: 4096,
    diskSize: "20g",
    serviceCidr: "10.43.0.0/16",
  },
  sandboxGrantAddresses: addresses,
});

const load = (environment: ReturnType<typeof localWith>) =>
  loadSandboxGrants("/repo", environment as never, noFlags);

beforeEach(() => {
  path.join.mockReset();
  path.join.mockImplementation((...parts: string[]) => parts.join("/"));
  fs.readFile.mockReset();
  listHolds(valid);
});

test("gives the grant host, Service port, pod port, the address that the environment gives it, and header while agent-runtime-grants is on", async () => {
  expect(await load(localWith())).toEqual([
    {
      name: "made-up-payments",
      host: "recording-api.kore-credential-provider.svc",
      port: 80,
      podPort: 8080,
      address: "10.96.0.60",
      header: "Authorization",
    },
  ]);
});

test.each([
  ["is off", localWith({ "made-up-payments": "10.96.0.60" }, false)],
  [
    "is not declared",
    {
      name: "local",
      features: {},
      k3d: localWith().k3d,
      sandboxGrantAddresses: {},
    },
  ],
])(
  "gives no grant, and reads no file, while agent-runtime-grants %s",
  async (_, environment) => {
    expect(await load(environment as never)).toBeUndefined();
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

  await expect(load(localWith())).rejects.toThrow(list);
});

test.each([["Bad_Name"], ["a.b"]])(
  "refuses the grant name %s, and names it",
  async (name) => {
    listHolds(
      `grants:\n  ${name}:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n    header: Authorization\n`,
    );

    await expect(load(localWith({ [name]: "10.96.0.60" }))).rejects.toThrow(
      `"${name}"`,
    );
  },
);

test.each([
  "recording-api.kore-credential-provider.svc.cluster.local",
  "recording-api.kore-credential-provider.svc.",
  "recording-api.kore-credential-provider.svc:80",
  "10.96.0.10",
  "Recording-api.kore-credential-provider.svc",
  "recording-api.kore-credential-provider",
])("refuses the grant host %s, and names it", async (host) => {
  listHolds(
    `grants:\n  made-up-payments:\n    host: ${host}\n    port: 80\n    podPort: 8080\n    header: Authorization\n`,
  );

  await expect(load(localWith())).rejects.toThrow(`holds the host "${host}"`);
});

test.each(["0", "65536", "80.5", "eighty", "true"])(
  "refuses the grant port %s, and names it",
  async (port) => {
    listHolds(
      `grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: ${port}\n    podPort: 8080\n    header: Authorization\n`,
    );

    await expect(load(localWith())).rejects.toThrow(`holds the port "${port}"`);
  },
);

test("refuses port 443 of a grant, because the plain route carries no TLS, and names the grant", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 443\n    podPort: 8080\n    header: Authorization\n",
  );

  await expect(load(localWith())).rejects.toThrow(
    'holds the port "443" in grant made-up-payments, which the plain route does not carry; write another port, such as 80',
  );
});

test.each(["0", "65536", "80.5", "eighty", "true"])(
  "refuses the pod port %s, and names it",
  async (podPort) => {
    listHolds(
      `grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    podPort: ${podPort}\n    header: Authorization\n`,
    );

    await expect(load(localWith())).rejects.toThrow(
      `holds the pod port "${podPort}" in grant made-up-payments`,
    );
  },
);

test("refuses a grant with no pod port, and names the grant", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    header: Authorization\n",
  );

  await expect(load(localWith())).rejects.toThrow(
    'holds the pod port "undefined" in grant made-up-payments',
  );
});

test("refuses a grant with no header, and names the grant", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n",
  );

  await expect(load(localWith())).rejects.toThrow(
    'holds the header "undefined" in grant made-up-payments',
  );
});

test("refuses two grants with the same host, and names the host and both grants", async () => {
  listHolds(
    "grants:\n  first-grant:\n    host: receiver.ns.svc\n    port: 80\n    podPort: 8080\n    header: Authorization\n  second-grant:\n    host: receiver.ns.svc\n    port: 8080\n    podPort: 9090\n    header: Authorization\n",
  );

  await expect(
    load(
      localWith({ "first-grant": "10.96.0.60", "second-grant": "10.96.0.61" }),
    ),
  ).rejects.toThrow(
    'holds the host "receiver.ns.svc" in two grants, first-grant and second-grant',
  );
});

test.each([
  ["the low edge", "10.96.0.0"],
  ["the high edge", "10.111.255.255"],
])(
  "gives a grant address at %s of the local service CIDR",
  async (_, address) => {
    const [grant] = (await load(localWith({ "made-up-payments": address })))!;

    expect(grant!.address).toBe(address);
  },
);

test.each([
  ["just below the low edge", "10.95.255.255"],
  ["just above the high edge", "10.112.0.0"],
  ["a public address", "8.8.8.8"],
])(
  "refuses a grant address at %s, outside the local service CIDR, and names the CIDR",
  async (_, address) => {
    await expect(
      load(localWith({ "made-up-payments": address })),
    ).rejects.toThrow(
      `environment local holds the address "${address}" for grant made-up-payments, which lies outside the service CIDR 10.96.0.0/12`,
    );
  },
);

test.each([
  ["the low edge of a managed service CIDR", "10.43.0.0"],
  ["the high edge of a managed service CIDR", "10.43.255.255"],
])("gives a grant address at %s", async (_, address) => {
  const [grant] = (await loadSandboxGrants(
    "/repo",
    managedWith({ "made-up-payments": address }) as never,
    noFlags,
  ))!;

  expect(grant!.address).toBe(address);
});

test.each([
  ["just below the low edge of a managed service CIDR", "10.42.255.255"],
  ["just above the high edge of a managed service CIDR", "10.44.0.0"],
])(
  "refuses a grant address %s, and names the managed service CIDR",
  async (_, address) => {
    await expect(
      loadSandboxGrants(
        "/repo",
        managedWith({ "made-up-payments": address }) as never,
        noFlags,
      ),
    ).rejects.toThrow("outside the service CIDR 10.43.0.0/16");
  },
);

test("refuses a grant with no address in its environment, and names the grant and the environment", async () => {
  await expect(load(localWith({}))).rejects.toThrow(
    "environment local gives grant made-up-payments no address",
  );
});

test("refuses an environment that records no service CIDR, and names the environment", async () => {
  await expect(
    loadSandboxGrants(
      "/repo",
      {
        name: "nonprod",
        features: { "agent-runtime-grants": true },
        sandboxGrantAddresses: { "made-up-payments": "10.96.0.60" },
      } as never,
      noFlags,
    ),
  ).rejects.toThrow(
    "environment nonprod records no valid service CIDR, so kore cannot check the address of grant made-up-payments",
  );
});

test.each([
  ["10.96.0", "10.96.0"],
  ["10.96.0.256", "10.96.0.256"],
  ["10.96.0.60/32", "10.96.0.60/32"],
  ["ten.ninety.six.sixty", "ten.ninety.six.sixty"],
])("refuses the address %s, and names it", async (_, address) => {
  await expect(
    load(localWith({ "made-up-payments": address })),
  ).rejects.toThrow(
    `holds the address "${address}" for grant made-up-payments`,
  );
});

test.each(["127.0.0.1", "127.0.53.7", "169.254.169.254", "169.254.0.1"])(
  "refuses the loopback or link-local address %s of a grant, and names it",
  async (address) => {
    await expect(
      load(localWith({ "made-up-payments": address })),
    ).rejects.toThrow(
      `holds the address "${address}" for grant made-up-payments, which is a loopback or link-local address`,
    );
  },
);

test("refuses a wildcard host of a grant, and names it", async () => {
  listHolds(
    "grants:\n  made-up-payments:\n    host: '*.kore-credential-provider.svc'\n    port: 80\n    podPort: 8080\n    header: Authorization\n",
  );

  await expect(load(localWith())).rejects.toThrow(
    'holds the host "*.kore-credential-provider.svc"',
  );
});
