import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { environmentStatePath } from "../runtime/index.js";
import { readAppImageLock, writeAppImageService } from "./app-image-lock.js";

vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("../runtime/index.js", () => ({ environmentStatePath: vi.fn() }));

const source = "/repo/.kore/state/environments/local/app-images.lock.json";
const commit = "a".repeat(40);
const digestB = `sha256:${"b".repeat(64)}`;
const bffRepository = "registry.kore.internal/corekraft/lanes/bff";

function missingFile(): Error {
  return Object.assign(new Error("no such file"), { code: "ENOENT" });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(environmentStatePath).mockReturnValue(source);
  vi.mocked(dirname).mockReturnValue("/repo/.kore/state/environments/local");
  vi.mocked(mkdir).mockResolvedValue(undefined);
  vi.mocked(rm).mockResolvedValue(undefined);
});

test("reading a lock whose service has only a bff component returns that service with no frontend component", async () => {
  vi.mocked(readFile).mockResolvedValue(
    JSON.stringify({
      version: 1,
      services: {
        lanes: {
          commit,
          components: { bff: { repository: bffRepository, digest: digestB } },
        },
      },
    }),
  );

  const lock = await readAppImageLock("/repo", "local");

  expect(lock?.services.lanes?.components).toEqual({
    bff: { repository: bffRepository, digest: digestB },
  });
});

test("a write of a service with only a bff component writes no frontend component for it", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await writeAppImageService("/repo", "local", "lanes", {
    commit,
    components: { bff: { repository: bffRepository, digest: digestB } },
  });

  const payload = vi.mocked(writeFile).mock.calls[0]?.[1];
  if (typeof payload !== "string") {
    throw new Error("the lock write passed no string payload to writeFile");
  }
  const written = JSON.parse(payload);
  expect(written.services.lanes.components).toEqual({
    bff: { repository: bffRepository, digest: digestB },
  });
});
