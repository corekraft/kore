import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const canaryPath = "infra/environments/local/organizations/canary.json";

let root: string;
let previousRoot: string | undefined;
const written: string[] = [];

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "kore-validate-canary-"));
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
  await cp(new URL("apps/", repository), join(root, "apps"), {
    recursive: true,
  });
  await rm(join(root, "docs"), { recursive: true, force: true });
  await cp(
    new URL("docs/decisions/", repository),
    join(root, "docs/decisions"),
    { recursive: true },
  );
  await cp(new URL(".sops.yaml", repository), join(root, ".sops.yaml"));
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

function output(): string {
  return written.join("");
}

test("kore validate passes the canary record that the local overlay ships, and reports its default zone", async () => {
  expect(await main(["validate", "--json", "--environment", "local"])).toBe(0);
  const report = JSON.parse(output()) as {
    organizations: { name: string; zone: string }[];
  };
  expect(report.organizations).toEqual([
    { name: "canary", zone: "canary.kore.internal" },
  ]);
});

test("kore validate refuses the shipped canary record without spec.quota, naming spec.quota", async () => {
  const shipped = JSON.parse(
    await readFile(new URL(canaryPath, repository), "utf8"),
  ) as { spec: { tenant: string; parent: string } };
  await writeFile(
    join(root, canaryPath),
    JSON.stringify({
      ...shipped,
      spec: { tenant: shipped.spec.tenant, parent: shipped.spec.parent },
    }),
  );
  await expect(main(["validate", "--environment", "local"])).rejects.toThrow(
    `${canaryPath}.spec.quota: is required for a suborg, and has no default: set requests.cpu, requests.memory, pods and storage`,
  );
});

test.each(["vps", "managed-example"])(
  "kore validate for %s reports no suborg, since only the local overlay ships the canary record",
  async (environment) => {
    expect(
      await main(["validate", "--json", "--environment", environment]),
    ).toBe(0);
    expect(JSON.parse(output())).not.toHaveProperty("organizations");
  },
);
