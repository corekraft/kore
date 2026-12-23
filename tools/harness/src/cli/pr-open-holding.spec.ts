import { describe, expect, it, vi } from "vitest";
import { requireCleanHoldingTexts } from "./pr-open-holding.js";

const madeUp = `${["sk", "ant", ""].join("-")}${"made-up-".repeat(4)}`;
const answer = (stdout: string, code = 0) => ({ stdout, stderr: "bad", code });

function world(
  options: Record<string, string> = { title: "feat: a result" },
  log = answer("1234567\n"),
) {
  const run = vi.fn((command: string, _args: readonly string[]) =>
    Promise.resolve(command === "git" ? log : answer("")),
  );
  const deps = { runner: { run }, root: () => Promise.resolve("/repo") };
  return { context: { options, deps } as never, run };
}

const body = "Summary.\n";
const scans = (run: ReturnType<typeof world>["run"]) =>
  run.mock.calls.filter(([command]) => command === "trufflehog");

describe("requireCleanHoldingTexts", () => {
  it("asks git for a holding commit on the head that becomes the pull request", async () => {
    const { context, run } = world({ head: "my-branch" });

    await requireCleanHoldingTexts(context, body);

    expect(run.mock.calls[0]?.[1]).toEqual([
      "log",
      "--format=%H",
      "--grep=^Holding commit: ",
      "origin/main..my-branch",
    ]);
  });

  it("does not scan a branch with no holding commit", async () => {
    const { context, run } = world({}, answer(""));

    await requireCleanHoldingTexts(context, madeUp);

    expect(scans(run)).toEqual([]);
  });

  it("scans the title and the body of a branch with a holding commit", async () => {
    const { context, run } = world();

    await requireCleanHoldingTexts(context, body);

    expect(scans(run)).toHaveLength(2);
    expect(run.mock.calls[0]?.[1]).toContain("origin/main..HEAD");
  });

  it.each([
    ["title", madeUp, ""],
    ["body", "", `x ${madeUp}`],
  ])("refuses a credential in the %s, without showing it", async (at, t, b) => {
    const refused = requireCleanHoldingTexts(world({ title: t }).context, b);

    await expect(refused).rejects.toThrow(
      `The ${at} of the pull request holds a secret`,
    );
    await expect(refused).rejects.toThrow("then rerun `harness pr open`");
    await expect(refused).rejects.not.toThrow(madeUp);
  });

  it("refuses when git cannot list the commits, and says what to fetch", async () => {
    const { context } = world({}, answer("", 128));

    await expect(requireCleanHoldingTexts(context, body)).rejects.toThrow(
      "`git log origin/main..HEAD` failed: bad. Run `git fetch origin main`",
    );
  });
});
