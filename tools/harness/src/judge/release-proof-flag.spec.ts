import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot } from "../runtime/index.js";
import { fakeDeps } from "./precheck-support.js";
import { RELEASE_PROOF_FLAG, releaseProofOn } from "./release-proof-flag.js";
import { localFlagOn } from "./self-change-flag.js";

vi.mock("../runtime/index.js");
vi.mock("./self-change-flag.js");

const deps = fakeDeps({ run: vi.fn() });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("releaseProofOn reads the judge-release-proof flag", () => {
  it("names the judge-release-proof flag", () => {
    expect(RELEASE_PROOF_FLAG).toBe("judge-release-proof");
  });

  it.each([true, false])(
    "answers %s as the main checkout's local overlay does",
    async (on) => {
      vi.mocked(bundleMainRoot).mockResolvedValue("/main");
      vi.mocked(localFlagOn).mockResolvedValue(on);

      expect(await releaseProofOn(deps)).toBe(on);
      expect(localFlagOn).toHaveBeenCalledWith(
        deps.fs,
        "/main",
        "judge-release-proof",
      );
    },
  );

  it("is off, and reads no overlay, when the main checkout is not found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    expect(await releaseProofOn(deps)).toBe(false);
    expect(localFlagOn).not.toHaveBeenCalled();
  });
});
