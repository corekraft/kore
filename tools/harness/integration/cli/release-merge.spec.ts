import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { HEAD_SHA, precheck, REPO, report, REVIEWER } from "./judge-support.js";
import { LABEL, PULL, releaseScenario } from "./release-merge-support.js";

type Release = ReturnType<typeof releaseScenario>;

const merge = ({ h }: Release) =>
  run(["judge", "merge", "42", "--reviewer", REVIEWER], h.deps);

const writesOf = ({ h }: Release) =>
  h.runner.calls
    .filter((c) => c.command === "gh")
    .filter((c) => ["edit", "merge"].includes(c.args[1] ?? ""))
    .map((c) => c.args.join(" "));

describe("a release pull request through the real precheck and judge merge", () => {
  it("is refused with the flag off, and is read no further than before", async () => {
    const off = releaseScenario({ flag: false });

    expect(await precheck(off.h)).toBe(1);
    expect(report(off.h)).toMatchObject({ ok: false, patternMatches: false });
    expect(report(off.h)).not.toHaveProperty("releaseProof");
    expect(await merge(off)).toBe(1);
    expect(off.h.runner.calls.filter((c) => c.args.includes(PULL))).toEqual([]);
    expect(writesOf(off)).toEqual([]);
  });

  it("passes the precheck on its release content proof with the flag on", async () => {
    const on = releaseScenario({ flag: true });

    expect(await precheck(on.h)).toBe(0);
    expect(report(on.h)).toMatchObject({
      ok: true,
      releaseProof: { result: "pass" },
    });
  });

  it("merges with the label off, then puts it back, and never passes --admin", async () => {
    const on = releaseScenario({ flag: true });

    expect(await merge(on)).toBe(0);
    expect(writesOf(on)).toEqual([
      `pr edit 42 --repo ${REPO} --remove-label ${LABEL}`,
      `pr merge 42 --repo ${REPO} --squash --match-head-commit ${HEAD_SHA}`,
      `pr edit 42 --repo ${REPO} --add-label ${LABEL}`,
    ]);
    expect(on.h.runner.calls.flatMap((c) => c.args)).not.toContain("--admin");
  });

  it("leaves the label off when the title changes during the merge", async () => {
    const on = releaseScenario({ flag: true });
    on.state.atMerge = () => {
      on.state.title = "chore(main): release 9.9.9";
    };

    expect(await merge(on)).toBe(1);
    expect(on.h.err()).toContain("merged, not released: rule 17");
    expect(on.state.labels).toEqual([]);
  });
});
