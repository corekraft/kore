import { beforeEach, expect, test, vi } from "vitest";
import { isLocalProvider } from "../config/index.js";
import {
  buildAndSignLocalImage,
  loadImageLock,
  pruneStaleImageTags,
} from "../images/index.js";
import { platformUp } from "../platform/index.js";
import { environmentStatePath } from "../runtime/index.js";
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

const repository = fakeRepository();

beforeEach(() => {
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(environmentStatePath).mockReturnValue("/repo/.kore/local.json");
  vi.mocked(pruneStaleImageTags).mockResolvedValue(undefined);
  vi.mocked(loadImageLock).mockResolvedValue(imageLock("reference"));
  vi.mocked(buildAndSignLocalImage).mockImplementation(
    async (_repository, _runner, application) => builtImage(application),
  );
  vi.mocked(platformUp).mockResolvedValue(undefined);
});

test("local up asks platform up to skip the live alert email when given the remove option", async () => {
  const { runner } = fakeRunner();
  await localUp(repository, runner, {}, { removeAlertDelivery: true });
  expect(platformUp).toHaveBeenCalledWith(repository, runner, {
    removeAlertDelivery: true,
  });
});

test("local up without the remove option does not ask platform up to skip the live alert email", async () => {
  const { runner } = fakeRunner();
  await localUp(repository, runner);
  expect(
    vi.mocked(platformUp).mock.calls[0]?.[2]?.removeAlertDelivery,
  ).not.toBe(true);
});
