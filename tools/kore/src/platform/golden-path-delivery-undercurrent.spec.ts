import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { undercurrentDeliveryValues } from "./golden-path-delivery-undercurrent.js";

vi.mock("node:fs/promises");

function repositoryIn(name: string, features: Record<string, boolean>) {
  return {
    root: "/repo",
    environment: { name, features },
  } as unknown as Repository;
}

function recordNaming(environments: string[]) {
  return JSON.stringify({ spec: { environments } });
}

function readRecord(read: () => Promise<string>) {
  vi.mocked(readFile).mockImplementation((async (path: string) => {
    if (path.endsWith("infra/services/undercurrent.yaml")) {
      return read();
    }
    throw new Error(`unexpected read of ${path}`);
  }) as unknown as typeof readFile);
}

beforeEach(() => {
  vi.resetAllMocks();
  readRecord(async () => recordNaming(["local"]));
});

test("carries undercurrentDelivery when the record names the environment and suborg-tenancy is off", async () => {
  const values = await undercurrentDeliveryValues(
    repositoryIn("local", { "undercurrent-delivery": true }),
  );
  expect(values).toEqual({ undercurrentDelivery: true });
});

test("refuses undercurrent-delivery on vps while the record does not name vps, saying how to fix it", async () => {
  await expect(
    undercurrentDeliveryValues(
      repositoryIn("vps", { "undercurrent-delivery": true }),
    ),
  ).rejects.toThrow(
    "undercurrent-delivery is on in vps but suborg-tenancy is off, so the sync delivers infra/services/undercurrent.yaml, which does not name vps in spec.environments; turn suborg-tenancy on, or turn undercurrent-delivery off",
  );
});

test("never tells the operator to name the environment in the Undercurrent record, since that duplicates the environment's own record", async () => {
  const refusal = await undercurrentDeliveryValues(
    repositoryIn("vps", { "undercurrent-delivery": true }),
  ).then(
    () => {
      throw new Error("expected the refusal");
    },
    (error: Error) => error.message,
  );
  expect(refusal).not.toContain("in that record");
});

test("lets undercurrent-delivery on vps once the record names vps", async () => {
  readRecord(async () => recordNaming(["local", "vps"]));
  const values = await undercurrentDeliveryValues(
    repositoryIn("vps", { "undercurrent-delivery": true }),
  );
  expect(values).toEqual({ undercurrentDelivery: true });
});

test("refuses undercurrent-delivery while the record file is missing, naming the environment", async () => {
  readRecord(() =>
    Promise.reject(Object.assign(new Error("missing"), { code: "ENOENT" })),
  );
  await expect(
    undercurrentDeliveryValues(
      repositoryIn("local", { "undercurrent-delivery": true }),
    ),
  ).rejects.toThrow("does not name local in spec.environments");
});

test("does not read the record while suborg-tenancy is on, since the suborg records carry the vps record", async () => {
  const values = await undercurrentDeliveryValues(
    repositoryIn("vps", {
      "undercurrent-delivery": true,
      "suborg-tenancy": true,
    }),
  );
  expect(values).toEqual({ undercurrentDelivery: true });
  expect(readFile).not.toHaveBeenCalled();
});

test("reads a record in block style as the same environments as the same record in JSON", async () => {
  readRecord(async () => "spec:\n  environments:\n    - local\n    - vps\n");
  const values = await undercurrentDeliveryValues(
    repositoryIn("vps", { "undercurrent-delivery": true }),
  );
  expect(values).toEqual({ undercurrentDelivery: true });
});

test("names the record file when the record is empty, since it has no spec to read", async () => {
  readRecord(async () => "");
  await expect(
    undercurrentDeliveryValues(
      repositoryIn("vps", { "undercurrent-delivery": true }),
    ),
  ).rejects.toThrow("infra/services/undercurrent.yaml");
});

test("refuses a block-style record that does not name the environment, with the refusal the JSON form gets", async () => {
  readRecord(async () => "spec:\n  environments:\n    - local\n");
  await expect(
    undercurrentDeliveryValues(
      repositoryIn("vps", { "undercurrent-delivery": true }),
    ),
  ).rejects.toThrow(
    "undercurrent-delivery is on in vps but suborg-tenancy is off, so the sync delivers infra/services/undercurrent.yaml, which does not name vps in spec.environments",
  );
});

test("names the record file and the fault when the record has a YAML syntax fault", async () => {
  readRecord(async () => "spec:\n  environments: [local\n");
  await expect(
    undercurrentDeliveryValues(
      repositoryIn("vps", { "undercurrent-delivery": true }),
    ),
  ).rejects.toThrow(
    /^infra\/services\/undercurrent\.yaml: a registration must be valid YAML, in block or flow style: .*line \d+/,
  );
});

test("carries no undercurrentDelivery key and reads no record while undercurrent-delivery is off", async () => {
  const values = await undercurrentDeliveryValues(
    repositoryIn("vps", { "undercurrent-delivery": false }),
  );
  expect(values).not.toHaveProperty("undercurrentDelivery");
  expect(readFile).not.toHaveBeenCalled();
});
