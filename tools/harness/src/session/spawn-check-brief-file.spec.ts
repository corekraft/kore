import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { resolveTier, undefinedRoleError } from "./agent-definition.js";
import { contextOf, fakeDeps, type FakeDeps } from "./deps-support.js";
import { hostLeaseRefusal } from "./host-lease.js";
import { sessionNameError } from "./names.js";
import { USAGE_ERROR } from "./output.js";
import { spawnLoadRefusal } from "./spawn-load.js";
import { checkRequest } from "./spawn-check.js";
import { tierInputError, tierOf } from "./tier-source.js";
import { parseTimeout } from "./wait.js";

vi.mock("./agent-definition.js");
vi.mock("./host-lease.js");
vi.mock("./names.js");
vi.mock("./spawn-load.js");
vi.mock("./tier-source.js");
vi.mock("./wait.js");

let deps: FakeDeps;

function request(
  options: Record<string, string | boolean> = {},
): CommandContext {
  return contextOf(deps, {
    options: {
      role: "reader",
      name: "image-trust-reader",
      ...options,
    },
  });
}

beforeEach(() => {
  deps = fakeDeps();
  vi.mocked(sessionNameError).mockReturnValue(undefined);
  vi.mocked(parseTimeout).mockReturnValue(60_000);
  vi.mocked(hostLeaseRefusal).mockResolvedValue(undefined);
  vi.mocked(spawnLoadRefusal).mockReturnValue(undefined);
  vi.mocked(tierInputError).mockReturnValue(undefined);
  vi.mocked(tierOf).mockResolvedValue({ tierSource: "definition" });
  vi.mocked(undefinedRoleError).mockResolvedValue(undefined);
  vi.mocked(resolveTier).mockResolvedValue({
    model: "claude-sonnet-5-5",
    effort: "high",
  });
});

describe("checkRequest reads --brief-file as the brief", () => {
  it("runs with the file's content as the brief and reads the named path", async () => {
    deps.fs.readFile.mockResolvedValue("Review the long diff.\n");

    const requested = await checkRequest(
      request({ "brief-file": "/repo/.kore/brief/pr42-reviewer.task.md" }),
    );

    expect(deps.fs.readFile).toHaveBeenCalledExactlyOnceWith(
      "/repo/.kore/brief/pr42-reviewer.task.md",
    );
    expect(requested).toMatchObject({
      values: { brief: "Review the long diff.\n" },
    });
  });

  it("refuses --brief with --brief-file before reading any file", async () => {
    await expect(
      checkRequest(request({ brief: "Inline.", "brief-file": "/x.md" })),
    ).resolves.toEqual({
      error: "Use either --brief or --brief-file, not both.",
      code: USAGE_ERROR,
    });
    expect(deps.fs.readFile).not.toHaveBeenCalled();
  });

  it("names the missing brief as --brief or --brief-file", async () => {
    await expect(checkRequest(request())).resolves.toEqual({
      error: "Missing --brief or --brief-file.",
      code: USAGE_ERROR,
    });
  });

  it("refuses a --brief-file that cannot be read, naming the path", async () => {
    deps.fs.readFile.mockRejectedValue(new Error("ENOENT: no such file"));

    await expect(
      checkRequest(request({ "brief-file": "/repo/.kore/brief/missing.md" })),
    ).resolves.toEqual({
      error:
        "Cannot read --brief-file /repo/.kore/brief/missing.md: ENOENT: no such file. Write the brief to that path, then rerun.",
      code: USAGE_ERROR,
    });
  });

  it("refuses an empty --brief-file, as it refuses an empty brief", async () => {
    deps.fs.readFile.mockResolvedValue("");

    await expect(
      checkRequest(request({ "brief-file": "/repo/.kore/brief/empty.md" })),
    ).resolves.toEqual({
      error:
        "--brief-file /repo/.kore/brief/empty.md is empty. Write the brief into it, then rerun.",
      code: USAGE_ERROR,
    });
  });
});
