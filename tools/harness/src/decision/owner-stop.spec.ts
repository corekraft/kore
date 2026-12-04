import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay, type Overlay } from "../flag/index.js";
import { isTaggedComment } from "../ledger/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  loopOwnerStopOn,
  OWNER_STOP_FLAG,
  standingHoldOf,
  type StopComment,
} from "./owner-stop.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({ isTaggedComment: vi.fn() }));

const OWNER = "owner-login";
const fs = {} as FileSystem;

const comment = (body: string, minute: number, login = OWNER): StopComment => ({
  body,
  login,
  at: `2026-12-04T10:${String(minute).padStart(2, "0")}:00Z`,
  url: `https://example.com/c/${minute}`,
});

const overlayWith = (features: Record<string, boolean>): Overlay => ({
  environment: "local",
  path: "environments/local/environment.yaml",
  text: "",
  features,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isTaggedComment).mockImplementation((body) =>
    body.startsWith("TAGGED "),
  );
  vi.mocked(environments).mockResolvedValue(["local"]);
});

describe("the owner's stop on the owner-items issue", () => {
  it.each(["hold all", "Hold All.", "  HOLD ALL!\n"])(
    "stands after the owner writes %j",
    (body) => {
      expect(standingHoldOf([comment(body, 1)], OWNER)).toEqual({
        at: "2026-12-04T10:01:00Z",
        url: "https://example.com/c/1",
      });
    },
  );

  it("is lifted by a later resume", () => {
    expect(
      standingHoldOf([comment("hold all", 1), comment("Resume.", 2)], OWNER),
    ).toBeUndefined();
  });

  it("stands again after a hold all that follows a resume, in time order whatever the list order", () => {
    expect(
      standingHoldOf(
        [comment("hold all", 3), comment("hold all", 1), comment("resume", 2)],
        OWNER,
      )?.at,
    ).toBe("2026-12-04T10:03:00Z");
  });

  it.each(["hold all?", "hold", "do not hold all", "resume"])(
    "is not set by %j",
    (body) => {
      expect(standingHoldOf([comment(body, 1)], OWNER)).toBeUndefined();
    },
  );

  it("is never set by a tagged comment", () => {
    vi.mocked(isTaggedComment).mockReturnValue(true);

    expect(standingHoldOf([comment("hold all", 1)], OWNER)).toBeUndefined();
  });

  it("is never lifted by a tagged comment", () => {
    vi.mocked(isTaggedComment).mockImplementation((body) => body === "resume");

    expect(
      standingHoldOf([comment("hold all", 1), comment("resume", 2)], OWNER),
    ).toBeDefined();
  });

  it("is neither set nor lifted by anyone but the owner", () => {
    expect(
      standingHoldOf([comment("hold all", 1, "stranger")], OWNER),
    ).toBeUndefined();
    expect(
      standingHoldOf(
        [comment("hold all", 1), comment("resume", 2, "stranger")],
        OWNER,
      ),
    ).toBeDefined();
  });
});

describe("loopOwnerStopOn", () => {
  it("names the harness flag loop-owner-stop", () => {
    expect(OWNER_STOP_FLAG).toBe("loop-owner-stop");
  });

  it("is on only when the local overlay sets loop-owner-stop to true", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlayWith({ "loop-owner-stop": true }),
    );

    expect(await loopOwnerStopOn(fs, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it.each([
    ["false", { "loop-owner-stop": false }],
    ["absent", {}],
  ])("is off when the flag is %s", async (_name, features) => {
    vi.mocked(readOverlay).mockResolvedValue(overlayWith(features));

    expect(await loopOwnerStopOn(fs, "/repo")).toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["managed-example"]);

    expect(await loopOwnerStopOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});
