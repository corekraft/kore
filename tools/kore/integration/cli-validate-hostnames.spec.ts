import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest";
import { main } from "../src/testing/index.js";

const repository = new URL("../../../", import.meta.url);
const servicesDir = "infra/environments/local/services";
const reservedList = "infra/catalog/reserved-hostnames.json";

let root: string;
let previousRoot: string | undefined;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "kore-validate-hostnames-"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

beforeEach(async () => {
  previousRoot = process.env.KORE_ROOT;
  written.length = 0;
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    written.push(String(chunk));
    return true;
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await rm(join(root, "infra"), { recursive: true, force: true });
  await rm(join(root, "apps"), { recursive: true, force: true });
  await cp(new URL("infra/", repository), join(root, "infra"), {
    recursive: true,
  });
  await rm(join(root, "infra/environments/local/organizations"), {
    recursive: true,
    force: true,
  });
  await rm(join(root, "infra/services"), { recursive: true, force: true });
  await cp(new URL("apps/", repository), join(root, "apps"), {
    recursive: true,
  });
  await rm(join(root, "docs"), { recursive: true, force: true });
  await cp(
    new URL("docs/decisions/", repository),
    join(root, "docs/decisions"),
    { recursive: true },
  );
  process.env.KORE_ROOT = root;
});

afterEach(() => {
  if (previousRoot === undefined) {
    delete process.env.KORE_ROOT;
  } else {
    process.env.KORE_ROOT = previousRoot;
  }
  vi.restoreAllMocks();
});

async function records(files: Record<string, string>): Promise<void> {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
}

const service = (
  name: string,
  hostnames?: unknown,
  organization = "platform",
) =>
  JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name },
    spec: {
      organization,
      environments: ["local"],
      components: {
        frontend: {
          resources: { requests: { cpu: "100m", memory: "128Mi" } },
        },
      },
      ...(hostnames === undefined ? {} : { hostnames }),
    },
  });

const written: string[] = [];

function output(): string {
  return written.join("");
}

test("kore validate passes a service whose relative label no other record claims", async () => {
  await records({
    [`${servicesDir}/leads.json`]: service("leads", ["login"]),
  });
  expect(await main(["validate", "--json"])).toBe(0);
  expect(JSON.parse(output())).toMatchObject({ status: "valid" });
});

test("kore validate refuses a full hostname under the platform domain, naming the label to write", async () => {
  await records({
    [`${servicesDir}/leads.json`]: service("leads", ["login.kore.internal"]),
  });
  await expect(main(["validate"])).rejects.toThrow(
    `${servicesDir}/leads.json: spec.hostnames[0] is a full hostname under the platform domain: write the label alone, "login", and the platform domain is added to it`,
  );
});

test("kore validate refuses a second record that claims a name the first holds, naming the holder", async () => {
  await records({
    [`${servicesDir}/leads.json`]: service("leads", ["login"]),
    [`${servicesDir}/quotes.json`]: service("quotes", ["login"]),
  });
  await expect(main(["validate"])).rejects.toThrow(
    `${servicesDir}/quotes.json: spec.hostnames[0] "login.kore.internal" is already claimed by ${servicesDir}/leads.json (service leads in suborg platform): the first claim holds a name exclusively; remove it from this record or choose another name`,
  );
});

test("kore validate refuses a hostname the reserved-name list holds, with the file to read", async () => {
  await records({
    [`${servicesDir}/leads.json`]: service("leads", ["www"]),
  });
  await expect(main(["validate"])).rejects.toThrow(
    `${servicesDir}/leads.json: spec.hostnames[0] "www.kore.internal" is a reserved name: www cannot be claimed; the reserved names are in ${reservedList}; choose another name, for example www-app.kore.internal`,
  );
});

test("kore validate refuses a reserved-name list that drops a name the app model reserves", async () => {
  const list = JSON.parse(await readFile(join(root, reservedList), "utf8")) as {
    names: string[];
  };
  await records({
    [reservedList]: JSON.stringify({
      names: list.names.filter((name) => name !== "argocd"),
    }),
  });
  await expect(main(["validate"])).rejects.toThrow(
    `${reservedList}: names is missing "argocd", a suborg name the app model reserves (ADR 0165): add it, so no hostname claim takes a suborg's name`,
  );
});

const suborgRecord = (name: string, sandbox: boolean) =>
  JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Organization",
    metadata: { name },
    spec: {
      tenant: "platform",
      parent: "platform",
      quota: {
        requests: { cpu: "8", memory: "16Gi" },
        pods: 50,
        storage: "100Gi",
      },
      internalZone: `${name}.example.com`,
      sandbox,
    },
  });

const localEnvironment = "infra/environments/local/environment.yaml";

async function exampleDomainWithFlags(flagsOn: boolean): Promise<void> {
  const path = join(root, localEnvironment);
  const text = await readFile(path, "utf8");
  const domained = text.replace(
    '"domain": "kore.internal"',
    '"domain": "example.com"',
  );
  await writeFile(
    path,
    flagsOn
      ? domained
          .replace(
            '"service-listener-sets": false',
            '"service-listener-sets": true',
          )
          .replace(
            '"platform-hostname-ownership": false',
            '"platform-hostname-ownership": true',
          )
          .replace('"policy-inventory": false', '"policy-inventory": true')
          .replace('"suborg-tenancy": false', '"suborg-tenancy": true')
      : domained,
  );
}

test("kore validate refuses a sandbox suborg's claim of a name under the platform domain, with the sandbox rule, once service-listener-sets is on", async () => {
  await exampleDomainWithFlags(true);
  await records({
    "infra/environments/local/organizations/lab.json": suborgRecord(
      "lab",
      true,
    ),
    [`${servicesDir}/leads.json`]: service("leads", ["login"], "lab"),
  });
  await expect(main(["validate"])).rejects.toThrow(
    `${servicesDir}/leads.json: spec.hostnames[0] "login.<platform domain>" is outside the zone of sandbox suborg lab: a sandbox suborg may not claim outside its own zone lab.<platform domain>, so an experiment cannot take a shared name: name a host in lab.<platform domain>, for example shop.lab.<platform domain>`,
  );
});

test("kore validate refuses a sandbox suborg's claim of a name in another suborg's zone, with the sandbox rule, once service-listener-sets is on", async () => {
  await exampleDomainWithFlags(true);
  await records({
    "infra/environments/local/organizations/lab.json": suborgRecord(
      "lab",
      true,
    ),
    "infra/environments/local/organizations/shop.json": suborgRecord(
      "shop",
      false,
    ),
    [`${servicesDir}/leads.json`]: service(
      "leads",
      ["shop.shop.example.com"],
      "lab",
    ),
  });
  await expect(main(["validate"])).rejects.toThrow(
    `${servicesDir}/leads.json: spec.hostnames[0] "shop.shop.<platform domain>" is outside the zone of sandbox suborg lab: a sandbox suborg may not claim outside its own zone lab.<platform domain>, so an experiment cannot take a shared name: name a host in lab.<platform domain>, for example shop.lab.<platform domain>`,
  );
});

test("kore validate accepts the same claim from a suborg that is not a sandbox, with service-listener-sets on", async () => {
  await exampleDomainWithFlags(true);
  await records({
    "infra/environments/local/organizations/lab.json": suborgRecord(
      "lab",
      false,
    ),
    [`${servicesDir}/leads.json`]: service("leads", ["login"], "lab"),
  });
  expect(await main(["validate", "--json"])).toBe(0);
  expect(JSON.parse(output())).toMatchObject({ status: "valid" });
});

test("kore validate accepts a sandbox suborg's claim while service-listener-sets is off in the overlay", async () => {
  await exampleDomainWithFlags(false);
  await records({
    "infra/environments/local/organizations/lab.json": suborgRecord(
      "lab",
      true,
    ),
    [`${servicesDir}/leads.json`]: service("leads", ["login"], "lab"),
  });
  expect(await main(["validate", "--json"])).toBe(0);
  expect(JSON.parse(output())).toMatchObject({ status: "valid" });
});

test("kore validate refuses a malformed reserved-name list, naming the file", async () => {
  await records({ [reservedList]: JSON.stringify({ names: "www" }) });
  await expect(main(["validate"])).rejects.toThrow(
    `${reservedList}: names must be an array`,
  );
});
