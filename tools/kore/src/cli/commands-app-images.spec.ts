import { statSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { planAppImages, type AppImagesPlan } from "../delivery/index.js";
import { appImagesCommand } from "./commands-delivery.js";
import { fakeContext, parsedArgs } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("node:fs/promises");
vi.mock("../delivery/index.js");
vi.mock("./output.js");

const IMAGES =
  '[{"name":"api","context":".","dockerfile":"api/Dockerfile","carriesPlan":true}]';
const plan: AppImagesPlan = {
  version: "1.2.3",
  migrations: false,
  images: [
    {
      name: "api",
      context: ".",
      dockerfile: "api/Dockerfile",
      carriesPlan: true,
    },
  ],
};
const HERE = fileURLToPath(import.meta.url);
const FILE = statSync(HERE);
const DIRECTORY = statSync(dirname(HERE));

function enoent(): Error {
  return Object.assign(new Error("ENOENT"), { code: "ENOENT" });
}

const run = () =>
  appImagesCommand(fakeContext({ parsed: parsedArgs({}, ["/work/leads"]) }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(planAppImages).mockResolvedValue(plan);
  vi.mocked(stat).mockResolvedValue(FILE);
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (path === "/work/leads/VERSION") {
      return "1.2.3\n";
    }
    if (path === "/work/leads/images.json") {
      return IMAGES;
    }
    throw enoent();
  });
});

describe("app-images reads the app directory and hands the planner its files", () => {
  test("reads VERSION and images.json from the app root, as text", async () => {
    await run();
    expect(planAppImages).toHaveBeenCalledWith(
      expect.objectContaining({ versionText: "1.2.3\n", imagesText: IMAGES }),
    );
  });

  test("a missing VERSION or images.json reaches the planner as undefined, so the planner can name it", async () => {
    vi.mocked(readFile).mockRejectedValue(enoent());
    await run();
    expect(planAppImages).toHaveBeenCalledWith(
      expect.objectContaining({
        versionText: undefined,
        imagesText: undefined,
      }),
    );
  });

  test("detects migrations/ as a directory at the app root", async () => {
    vi.mocked(stat).mockImplementation(async (path) => {
      if (path === "/work/leads/migrations") {
        return DIRECTORY;
      }
      return FILE;
    });
    await run();
    expect(planAppImages).toHaveBeenCalledWith(
      expect.objectContaining({ migrations: true }),
    );
  });

  test("reports no migrations/ when nothing exists at that path", async () => {
    vi.mocked(stat).mockRejectedValue(enoent());
    await run();
    expect(planAppImages).toHaveBeenCalledWith(
      expect.objectContaining({ migrations: false }),
    );
  });

  test("resolves the paths the planner names against the app directory", async () => {
    await run();
    const input = vi.mocked(planAppImages).mock.calls[0]?.[0];
    await input?.kindOf("api/Dockerfile");
    expect(stat).toHaveBeenCalledWith("/work/leads/api/Dockerfile");
  });

  test("hands the planner the real path of a path it names, so a link out of the app is seen", async () => {
    vi.mocked(realpath).mockResolvedValue("/home/runner/.docker/config.json");
    await run();
    const input = vi.mocked(planAppImages).mock.calls[0]?.[0];
    await expect(input?.realPathOf("api/Dockerfile")).resolves.toBe(
      "/home/runner/.docker/config.json",
    );
    expect(realpath).toHaveBeenCalledWith("/work/leads/api/Dockerfile");
  });

  test("a path with no real place reaches the planner as undefined, which the kind check reports", async () => {
    vi.mocked(realpath).mockRejectedValue(enoent());
    await run();
    const input = vi.mocked(planAppImages).mock.calls[0]?.[0];
    await expect(input?.realPathOf("missing")).resolves.toBeUndefined();
  });
});

describe("app-images prints the plan, or refuses with the planner's message", () => {
  test("a usable app prints its plan as JSON and exits 0", async () => {
    expect(await run()).toBe(0);
    expect(print).toHaveBeenCalledWith(plan, true);
  });

  test("a declaration the planner refuses fails the command with its message", async () => {
    vi.mocked(planAppImages).mockRejectedValue(
      new Error("VERSION is missing at the app root"),
    );
    await expect(run()).rejects.toThrow("VERSION is missing at the app root");
    expect(print).not.toHaveBeenCalled();
  });

  test("without an app directory it names the whole command", async () => {
    await expect(
      appImagesCommand(fakeContext({ parsed: parsedArgs({}) })),
    ).rejects.toThrow(
      "app-images needs the app directory: kore app-images <dir>",
    );
    expect(planAppImages).not.toHaveBeenCalled();
  });
});
