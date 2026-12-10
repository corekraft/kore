import { expect, it, vi } from "vitest";
import { BranchReview, type BranchReviewPorts } from "./review-branch.js";
import { readVerdict } from "./review-verdict-read.js";
vi.mock("./review-verdict-read.js", () => ({ readVerdict: vi.fn(() => []) }));
const ports = () => ({
  snapshot: vi.fn(async () => ({
    head: "a".repeat(40),
    diff: "diff --git a/x b/x",
  })),
  spawn: vi.fn(),
  wait: vi.fn<BranchReviewPorts["wait"]>(async () => ({ outcome: "done" })),
  read: vi.fn(async () => "VERDICT: none\nEND VERDICT"),
  close: vi.fn(),
  record: vi.fn(),
});
it("reviews the diff without a PR port and records the head", async () => {
  const io = ports();
  expect(await new BranchReview(io).run()).toEqual({
    head: "a".repeat(40),
    verdict: "none",
    findings: [],
  });
  expect(io.spawn).toHaveBeenCalledWith(
    "branch-aaaaaaaaaaaa-reviewer",
    expect.stringContaining("diff --git a/x b/x"),
  );
  expect(io.record).toHaveBeenCalledWith("a".repeat(40), 0);
  expect(io.close).toHaveBeenCalledWith("branch-aaaaaaaaaaaa-reviewer");
});
it("returns findings without posting them", async () => {
  const io = ports();
  const findings = ["x:1 | rule | wrong | fix"];
  vi.mocked(readVerdict).mockReturnValueOnce(findings);
  expect(await new BranchReview(io).run()).toEqual({
    head: "a".repeat(40),
    verdict: "findings",
    findings,
  });
  expect(io.record).toHaveBeenCalledWith("a".repeat(40), 1);
});
it("closes a blocked reviewer without recording a clean verdict", async () => {
  const io = ports();
  io.wait.mockResolvedValueOnce({ outcome: "blocked" });
  await expect(new BranchReview(io).run()).rejects.toThrow("blocked");
  expect(io.close).toHaveBeenCalledWith("branch-aaaaaaaaaaaa-reviewer");
  expect(io.record).not.toHaveBeenCalled();
});
it("refuses an unreadable verdict and closes the pane", async () => {
  const io = ports();
  vi.mocked(readVerdict).mockReturnValueOnce(undefined);
  await expect(new BranchReview(io).run()).rejects.toThrow("no VERDICT block");
  expect(io.close).toHaveBeenCalledWith("branch-aaaaaaaaaaaa-reviewer");
  expect(io.record).not.toHaveBeenCalled();
});
it("refuses an empty diff before spawning", async () => {
  const io = ports();
  io.snapshot.mockResolvedValue({ head: "a".repeat(40), diff: "" });
  await expect(new BranchReview(io).run()).rejects.toThrow(
    "no diff against main",
  );
  expect(io.spawn).not.toHaveBeenCalled();
  expect(io.record).not.toHaveBeenCalled();
});

it("starts no reviewer when the light check gives a reason", async () => {
  const io = { ...ports(), light: vi.fn(() => "the light reason") };
  expect(await new BranchReview(io).run()).toEqual({
    head: "a".repeat(40),
    verdict: "skipped",
    findings: [],
    reason: "the light reason",
  });
  expect(io.light).toHaveBeenCalledWith("diff --git a/x b/x");
  expect(io.spawn).not.toHaveBeenCalled();
  expect(io.record).not.toHaveBeenCalled();
});

it("starts the reviewer when the light check gives no reason", async () => {
  const io = { ...ports(), light: vi.fn(() => undefined) };
  expect(await new BranchReview(io).run()).toEqual({
    head: "a".repeat(40),
    verdict: "none",
    findings: [],
  });
  expect(io.spawn).toHaveBeenCalledTimes(1);
});
