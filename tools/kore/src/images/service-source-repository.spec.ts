import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { readServiceSourceRepository } from "./service-source-repository.js";

vi.mock("node:fs/promises");
vi.mock("node:path");

const root = "/repo";
const service = "undercurrent";
const environment = "vps";
const environmentRecord = `${root}/infra/environments/vps/services/undercurrent.json`;
const sharedRecord = `${root}/infra/services/undercurrent.yaml`;
const repository = "github.com/corekraft/undercurrent";

function missing(): Error {
  return Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" });
}

function record(spec: unknown): string {
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name: service },
    spec,
  });
}

function filesOn(files: Record<string, string | Error>): void {
  vi.mocked(readFile).mockImplementation((async (path: string) => {
    const entry = files[path];
    if (entry === undefined) {
      throw missing();
    }
    if (entry instanceof Error) {
      throw entry;
    }
    return entry;
  }) as never);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
});

test("reads the repository from the environment's record first and returns that record's path", async () => {
  filesOn({ [environmentRecord]: record({ repository }) });

  await expect(
    readServiceSourceRepository(root, environment, service),
  ).resolves.toEqual({ file: environmentRecord, repository });

  expect(readFile).toHaveBeenCalledWith(environmentRecord, "utf8");
  expect(readFile).not.toHaveBeenCalledWith(sharedRecord, "utf8");
});

test("reads the record in infra/services when the environment has no record", async () => {
  filesOn({ [sharedRecord]: record({ repository }) });

  await expect(
    readServiceSourceRepository(root, environment, service),
  ).resolves.toEqual({ file: sharedRecord, repository });

  expect(readFile).toHaveBeenCalledWith(sharedRecord, "utf8");
});

test("does not fall back to infra/services when the environment's record cannot be read for another reason", async () => {
  filesOn({
    [environmentRecord]: Object.assign(new Error("EACCES: permission denied"), {
      code: "EACCES",
    }),
    [sharedRecord]: record({ repository }),
  });

  await expect(
    readServiceSourceRepository(root, environment, service),
  ).rejects.toThrow("EACCES");

  expect(readFile).not.toHaveBeenCalledWith(sharedRecord, "utf8");
});

test.each([
  ["no repository", {}],
  ["an empty repository", { repository: "" }],
  ["a repository that is not a string", { repository: 42 }],
  ["an https URL", { repository: `https://${repository}` }],
  ["an owner with no name", { repository: "github.com/corekraft" }],
  ["extra path after the name", { repository: `${repository}/tree/main` }],
  ["a trailing slash", { repository: `${repository}/` }],
  [
    "a repository on another host",
    { repository: "gitlab.com/corekraft/undercurrent" },
  ],
])(
  "refuses a record with %s and names the file to correct",
  async (_label, spec) => {
    filesOn({ [environmentRecord]: record(spec) });

    await expect(
      readServiceSourceRepository(root, environment, service),
    ).rejects.toThrow(
      `${environmentRecord} has no spec.repository of the form github.com/<owner>/<name>`,
    );
  },
);

test("refuses a record with a YAML syntax fault and names the file and the fault", async () => {
  filesOn({ [environmentRecord]: "kind: Service\n  metadata: [\n" });

  await expect(
    readServiceSourceRepository(root, environment, service),
  ).rejects.toThrow(
    `${environmentRecord}: a registration must be valid YAML, in block or flow style`,
  );
});

test("reads a record in block style the same as the same record in JSON", async () => {
  filesOn({
    [sharedRecord]: `apiVersion: platform.kore.dev/v1alpha1
kind: Service
metadata:
  name: ${service}
spec:
  repository: ${repository}
`,
  });

  await expect(
    readServiceSourceRepository(root, environment, service),
  ).resolves.toEqual({ file: sharedRecord, repository });
});

test("names both record paths when neither record exists", async () => {
  filesOn({});

  const failure = readServiceSourceRepository(root, environment, service);

  await expect(failure).rejects.toThrow(environmentRecord);
  await expect(failure).rejects.toThrow(sharedRecord);
});
