import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { main } from "../../src/testing/index.js";

const repository = new URL("../../../../", import.meta.url);
const recordPath = "infra/environments/vps/services/undercurrent.json";

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "kore-vps-annotations-"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

beforeEach(async () => {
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

async function withAnnotations(annotations: Record<string, string>) {
  const record = JSON.parse(await readFile(join(root, recordPath), "utf8")) as {
    metadata: Record<string, unknown>;
  };
  record.metadata.annotations = annotations;
  await writeFile(join(root, recordPath), JSON.stringify(record));
}

test("kore validate accepts the vps record that carries the Argo CD compare option IgnoreExtraneous", async () => {
  expect(await main(["validate", "--environment", "vps"])).toBe(0);
});

test("kore validate refuses a vps record with a different annotation, naming the key and the one allowed", async () => {
  await withAnnotations({ owner: "me" });
  await expect(main(["validate", "--environment", "vps"])).rejects.toThrow(
    "metadata.annotations.owner is not a field of this record; the fields here are argocd.argoproj.io/compare-options",
  );
});
