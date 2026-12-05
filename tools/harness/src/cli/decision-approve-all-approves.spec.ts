import { beforeEach, describe, expect, it, vi } from "vitest";
import { approveAllsOf } from "../decision/index.js";
import { readOwnerItems } from "./decision-approve-all-reads.js";
import { approvesOf } from "./decision-approve-all-approves.js";
import { contextWith } from "./command-support.js";
import { ownerLogin } from "./poll-helpers.js";

vi.mock("../decision/index.js");
vi.mock("./decision-approve-all-reads.js");
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

const REPO = "corekraft/kore";
const OWNER = "corekraft-owner";
const AT = "2026-11-29T04:00:00Z";
const COMMENTS = [{ body: "approve all", at: AT, login: OWNER }];

function context() {
  return contextWith({ runner: { run: vi.fn() } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(readOwnerItems).mockResolvedValue({
    value: { body: "the inbox", comments: COMMENTS },
  });
  vi.mocked(approveAllsOf).mockReturnValue([{ at: AT }]);
});

describe("approvesOf lists the approve alls the owner login wrote, judged against that login", () => {
  it("returns the owner login with the approve alls approveAllsOf finds among the owner-items comments", async () => {
    const found = await approvesOf(context(), REPO);

    expect(approveAllsOf).toHaveBeenCalledWith(COMMENTS, OWNER);
    expect(found).toEqual({ value: { owner: OWNER, approves: [{ at: AT }] } });
  });

  it("refuses with the owner login's message, reading nothing, when the owner login cannot be read", async () => {
    vi.mocked(ownerLogin).mockResolvedValue({
      error: "the harness config is not valid JSON",
    });

    expect(await approvesOf(context(), REPO)).toEqual({
      error: "the harness config is not valid JSON",
    });
    expect(readOwnerItems).not.toHaveBeenCalled();
    expect(approveAllsOf).not.toHaveBeenCalled();
  });

  it("returns the owner-items read's message when that read fails", async () => {
    vi.mocked(readOwnerItems).mockResolvedValue({ error: "gh failed" });

    expect(await approvesOf(context(), REPO)).toEqual({ error: "gh failed" });
    expect(approveAllsOf).not.toHaveBeenCalled();
  });
});
