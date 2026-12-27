import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { main } from "../../../src/testing/index.js";

const repository = new URL("../../../../../", import.meta.url);
const servicesDir = "infra/environments/local/services";

let root: string;
let previousRoot: string | undefined;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "kore-validate-access-"));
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

const service = (name: string, access?: string) =>
  JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name },
    spec: {
      organization: "platform",
      environments: ["local"],
      components: {
        frontend: {
          resources: { requests: { cpu: "100m", memory: "128Mi" } },
          ...(access === undefined ? {} : { access }),
        },
      },
    },
  });

const written: string[] = [];

function output(): string {
  return written.join("");
}

test.skip("request 6910: [Capability request: a service with the reach public needs the external Gateway behind service-access-field](https://github.com/corekraft/kore/issues/6910) refuses a public-user service, once its request lands", async () => {
  await records({
    [`${servicesDir}/leads.json`]: service("leads", "public-user"),
  });
  await expect(main(["validate"])).rejects.toThrow("external Gateway");
});

test("kore validate passes a service that claims no access", async () => {
  await records({
    [`${servicesDir}/leads.json`]: service("leads"),
  });
  expect(await main(["validate", "--json"])).toBe(0);
  expect(JSON.parse(output())).toMatchObject({ status: "valid" });
});
