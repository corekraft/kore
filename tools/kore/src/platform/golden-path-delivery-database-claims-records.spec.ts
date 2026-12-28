import { beforeEach, expect, test, vi } from "vitest";
import { serviceRecords } from "./golden-path-delivery-database-claims.js";
import { git } from "./kore-repository.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  serviceRegistrationsDirectory: "infra/services",
}));
vi.mock("./kore-repository.js");

const revision = "a".repeat(40);
const repository = fakeRepository();
const { runner } = fakeRunner();

const blockRecord = `apiVersion: platform.kore.dev/v1alpha1
kind: Service
metadata:
  name: auth
spec:
  organization: shop
  databases:
    - name: auth-db
      version: 17
      size: 1Gi
      retentionPolicy: Retain
`;

const jsonRecord = JSON.stringify({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Service",
  metadata: { name: "auth" },
  spec: {
    organization: "shop",
    databases: [
      { name: "auth-db", version: 17, size: "1Gi", retentionPolicy: "Retain" },
    ],
  },
});

function committedAs(text: string) {
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    const listed =
      args[4] === "infra/services/" ? "infra/services/auth.yaml" : "";
    return args[0] === "ls-tree" ? listed : text;
  });
}

beforeEach(() => {
  vi.mocked(git).mockReset();
});

test("a record in block style gives the same service record as the same record in JSON", async () => {
  committedAs(blockRecord);
  const fromBlock = await serviceRecords(repository, runner, revision);
  committedAs(jsonRecord);
  const fromJson = await serviceRecords(repository, runner, revision);
  expect(fromBlock).toEqual(fromJson);
  expect(fromBlock).toEqual([
    expect.objectContaining({ name: "auth", organization: "shop" }),
  ]);
});

test("an empty record is refused by its file name, since it has no metadata to read", async () => {
  committedAs("");
  await expect(serviceRecords(repository, runner, revision)).rejects.toThrow(
    "infra/services/auth.yaml",
  );
});

test("a record with a YAML syntax fault is refused, and the error names the file and the fault", async () => {
  committedAs("kind: Service\n  metadata: [\n");
  await expect(serviceRecords(repository, runner, revision)).rejects.toThrow(
    /^infra\/services\/auth\.yaml: a registration must be valid YAML, in block or flow style: .*line \d+/,
  );
});
