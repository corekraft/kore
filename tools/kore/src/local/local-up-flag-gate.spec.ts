import { writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { appUp } from "../app/index.js";
import { isLocalProvider, type Repository } from "../config/index.js";
import {
  buildAndSignLocalImage,
  loadImageLock,
  pruneStaleImageTags,
} from "../images/index.js";
import { environmentStatePath } from "../runtime/index.js";
import { syncLocalSecrets } from "../security/index.js";
import { localUp } from "./local.js";
import {
  builtImage,
  fakeRepository,
  fakeRunner,
  imageLock,
} from "./local-support.js";

vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("../app/index.js");
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("../platform/index.js");
vi.mock("../security/index.js");
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  environmentStatePath: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(pruneStaleImageTags).mockReset();
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(dirname).mockImplementation((path) =>
    path.slice(0, path.lastIndexOf("/")),
  );
  vi.mocked(environmentStatePath).mockImplementation(
    (root, environment, file) =>
      `${root}/.kore/state/environments/${environment}/${file}`,
  );
  vi.mocked(loadImageLock).mockResolvedValue(imageLock("reference"));
  vi.mocked(syncLocalSecrets).mockResolvedValue(1);
  vi.mocked(buildAndSignLocalImage).mockImplementation(
    async (_repository, _runner, application) => builtImage(application),
  );
});

function repositoryGatedBy(features: Record<string, boolean>): Repository {
  return {
    ...fakeRepository({ features }),
    flags: {
      flags: [
        {
          name: "grants-service",
          kind: "feature",
          applies: ["local"],
          gates: ["apps/grants/**"],
        },
      ],
    },
  };
}

function recordBuildsAndDeploys(calls: string[]): void {
  vi.mocked(buildAndSignLocalImage).mockImplementation(
    async (_repository, _runner, application) => {
      calls.push(`build:${application}`);
      return builtImage(application);
    },
  );
  vi.mocked(appUp).mockImplementation(async (_repository, _runner, name) => {
    calls.push(`deploy:${name}`);
  });
}

test("local up skips an application whose gating flag is off: it builds and deploys nothing for it, the lock holds no entry for it, and stderr names the application and the flag", async () => {
  const { runner } = fakeRunner();
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const calls: string[] = [];
  vi.mocked(loadImageLock).mockResolvedValue(imageLock("grants", "reference"));
  recordBuildsAndDeploys(calls);

  await localUp(repositoryGatedBy({ "grants-service": false }), runner);

  expect(calls).toEqual(["build:reference", "deploy:reference"]);
  const written = JSON.parse(
    vi.mocked(writeFile).mock.calls.at(-1)![1] as string,
  ) as {
    entries: Record<string, unknown>;
  };
  expect(Object.keys(written.entries)).toEqual(["reference"]);
  expect(stderr.mock.calls).toEqual([
    [
      "local up skips grants: its feature flag grants-service gates apps/grants/** and is off in the local environment. The flag goes on only through its activation with harness flag activate, never through a hand edit of the environment file, so grants builds and deploys after that activation.\n",
    ],
  ]);
});

test("local up deploys an application whose gating flag is on after reference, and says nothing on stderr", async () => {
  const { runner } = fakeRunner();
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const calls: string[] = [];
  vi.mocked(loadImageLock).mockResolvedValue(imageLock("grants", "reference"));
  recordBuildsAndDeploys(calls);

  await localUp(repositoryGatedBy({ "grants-service": true }), runner);

  expect(calls).toEqual([
    "build:reference",
    "deploy:reference",
    "build:grants",
    "deploy:grants",
  ]);
  expect(stderr).not.toHaveBeenCalled();
});

test("local up deploys the applications no flag gates first, each group in name order, so a gated application waits behind them", async () => {
  const { runner } = fakeRunner();
  const calls: string[] = [];
  vi.mocked(loadImageLock).mockResolvedValue(
    imageLock("grants", "reference", "catalog"),
  );
  recordBuildsAndDeploys(calls);

  await localUp(repositoryGatedBy({ "grants-service": true }), runner);

  expect(calls).toEqual([
    "build:catalog",
    "deploy:catalog",
    "build:reference",
    "deploy:reference",
    "build:grants",
    "deploy:grants",
  ]);
});

test("local up keeps the name order of ungated applications around a skipped one", async () => {
  const { runner } = fakeRunner();
  const calls: string[] = [];
  vi.mocked(loadImageLock).mockResolvedValue(
    imageLock("reference", "grants", "catalog"),
  );
  recordBuildsAndDeploys(calls);

  await localUp(repositoryGatedBy({ "grants-service": false }), runner);

  expect(calls).toEqual([
    "build:catalog",
    "deploy:catalog",
    "build:reference",
    "deploy:reference",
  ]);
});
