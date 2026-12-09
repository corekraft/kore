import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { environmentStatePath } from "../runtime/index.js";
import {
  readAppImageLock,
  removeAppImageLock,
  writeAppImageService,
} from "./app-image-lock.js";

vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("../runtime/index.js", () => ({ environmentStatePath: vi.fn() }));

const source = "/repo/.kore/state/environments/local/app-images.lock.json";
const command =
  "kore images lock --environment local --service undercurrent --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex>";
const commit = "a".repeat(40);
const digestA = `sha256:${"a".repeat(64)}`;
const digestB = `sha256:${"b".repeat(64)}`;
const frontendRepository =
  "registry.kore.internal/corekraft/undercurrent/frontend";
const bffRepository = "registry.kore.internal/corekraft/undercurrent/bff";

function component(repository: string, digest: string) {
  return { repository, digest };
}

function undercurrent(overrides: Record<string, unknown> = {}) {
  return {
    commit,
    components: {
      frontend: component(frontendRepository, digestA),
      bff: component(bffRepository, digestB),
    },
    ...overrides,
  };
}

function lockOf(
  services: Record<string, unknown>,
  version: unknown = 1,
): string {
  return JSON.stringify({ version, services }, null, 2);
}

function missingFile(): Error {
  return Object.assign(new Error("no such file"), { code: "ENOENT" });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(environmentStatePath).mockReturnValue(source);
  vi.mocked(dirname).mockReturnValue("/repo/.kore/state/environments/local");
});

test("reading a lock whose digest is a tag fails, and the error names the file and the command that writes it again", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({
      undercurrent: undercurrent({
        components: {
          frontend: component(frontendRepository, "v1.2.3"),
          bff: component(bffRepository, digestB),
        },
      }),
    }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has a digest for undercurrent frontend that is not sha256 (a tag is refused); delete it, then run ${command} for each service`,
  );
});

test("the lock is the app-images.lock.json of the environment's state folder, so it stays under .kore/", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await readAppImageLock("/repo", "local");

  expect(environmentStatePath).toHaveBeenCalledWith(
    "/repo",
    "local",
    "app-images.lock.json",
  );
  expect(readFile).toHaveBeenCalledWith(source, "utf8");
});

test("reading a missing lock returns no lock and no error", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await expect(readAppImageLock("/repo", "local")).resolves.toBeUndefined();
});

test("reading a lock fails for any cause other than a missing file, and the cause is rethrown", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    "permission denied",
  );
});

test("a lock that is JSON null, or not JSON at all, is refused as a file to delete, not with a crash", async () => {
  vi.mocked(readFile).mockResolvedValue("null");
  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} is not a JSON object; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> for each service`,
  );

  vi.mocked(readFile).mockResolvedValue("{");
  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} is not valid JSON; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> for each service`,
  );
});

test("a service name that does not match [a-z0-9-]+ is refused with the placeholder command, never with the bad name in the command", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({ Under_current: undercurrent() }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has an invalid service name Under_current, and a service name must match [a-z0-9-]+; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> for each service`,
  );
  await expect(
    writeAppImageService("/repo", "local", "Under_current", undercurrent()),
  ).rejects.toThrow(
    `has an invalid service name Under_current, and a service name must match [a-z0-9-]+; rewrite it with kore images lock --environment local --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex>`,
  );
});

test("the check refuses a short commit and a tag in place of the commit, each error naming the file and the command", async () => {
  for (const bad of ["abc1234", "v1.2.3", "A".repeat(40)]) {
    vi.mocked(readFile).mockResolvedValue(
      lockOf({ undercurrent: undercurrent({ commit: bad }) }),
    );

    await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
      `app image lock ${source} has a commit for undercurrent that is not 40 lowercase hex characters (a tag or a short commit is refused); delete it, then run ${command} for each service`,
    );
  }
});

test("the check refuses a lock with a missing component, naming the component and the service", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({
      undercurrent: undercurrent({
        components: { frontend: component(frontendRepository, digestA) },
      }),
    }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has no bff component for undercurrent; delete it, then run ${command} for each service`,
  );
});

test("the check refuses a version it does not know, naming the version and the command", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({ undercurrent: undercurrent() }, 2),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has version 2, and only version 1 is known; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> for each service`,
  );
});

test("the check refuses a tag in a component repository, naming the file and the command", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({
      undercurrent: undercurrent({
        components: {
          frontend: component(`${frontendRepository}:latest`, digestA),
          bff: component(bffRepository, digestB),
        },
      }),
    }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has a tag in the repository of undercurrent frontend; delete it, then run ${command} for each service`,
  );
});

test("a write of one service keeps the entries of the other services as they were", async () => {
  const other = undercurrent({ commit: "c".repeat(40) });
  vi.mocked(readFile).mockResolvedValue(lockOf({ other }));

  await writeAppImageService("/repo", "local", "undercurrent", undercurrent());

  expect(writeFile).toHaveBeenCalledTimes(1);
  const [path, text] = vi.mocked(writeFile).mock.calls[0]!;
  expect(path).toBe(source);
  expect(JSON.parse(text as string)).toEqual({
    version: 1,
    services: { other, undercurrent: undercurrent() },
  });
});

test("a write with no lock yet creates the file with that one service, readable by the owner only", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await writeAppImageService("/repo", "local", "undercurrent", undercurrent());

  expect(mkdir).toHaveBeenCalledWith("/repo/.kore/state/environments/local", {
    recursive: true,
  });
  const [path, text, options] = vi.mocked(writeFile).mock.calls[0]!;
  expect(path).toBe(source);
  expect(JSON.parse(text as string)).toEqual({
    version: 1,
    services: { undercurrent: undercurrent() },
  });
  expect(options).toEqual({ mode: 0o600 });
});

test("a write of a bad entry refuses before it touches the file, so the file is not changed", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await expect(
    writeAppImageService(
      "/repo",
      "local",
      "undercurrent",
      undercurrent({ commit: "v1.2.3" }),
    ),
  ).rejects.toThrow(`rewrite it with ${command}`);

  expect(mkdir).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("removing the lock removes only the app image lock file, and a missing file is no error", async () => {
  await removeAppImageLock("/repo", "local");

  expect(rm).toHaveBeenCalledWith(source, { force: true });
  expect(rm).toHaveBeenCalledTimes(1);
});
