import { describe, expect, it } from "vitest";
import { run } from "../../../src/cli/index.js";
import {
  PATH,
  ghWrites,
  linked,
  record,
  withFlag,
} from "../../../src/testing/index.js";

const FLAG = ["--flag", "ingress-agentgateway", "--environment", "local"];
const RUN = "shared-run-1";
const WAIVER_URL =
  "https://github.com/corekraft/kore/issues/300#issuecomment-1";
const SKIPPED_IN_CI = process.env.CI === "true";

const liveProof = (extra: string[] = FLAG): string[] =>
  withFlag(
    withFlag(record(extra), "--kind", "verification"),
    "--source",
    "live-run",
  );

const outcomeSection = (file: string | undefined): string =>
  (file ?? "").split("## Outcome")[1] ?? "";

describe.skipIf(SKIPPED_IN_CI)(
  "the outcome record contract: a flag live run writes its shared run as a Run line",
  () => {
    it("writes the Run line into the outcome section when a flag live run names its run", async () => {
      const { h } = await linked();
      expect(await run(liveProof([...FLAG, "--run", RUN]), h.deps)).toBe(0);
      expect(outcomeSection(h.get(PATH))).toContain(`- Run: ${RUN}\n`);
    });

    it("writes no Run line when the outcome names no run", async () => {
      const { h } = await linked();
      expect(await run(liveProof(), h.deps)).toBe(0);
      expect(outcomeSection(h.get(PATH))).toContain(
        "- Flag: ingress-agentgateway\n",
      );
      expect(outcomeSection(h.get(PATH))).not.toMatch(/^- Run:/m);
    });

    it.each([
      { label: "one-letter", name: "a" },
      { label: "digits-only", name: "2026" },
      { label: "hyphenated", name: "run-2026-12-10" },
      { label: "64-character", name: "x".repeat(64) },
    ])(
      "accepts the $label run name of lowercase letters, digits and hyphens",
      async ({ name }) => {
        const { h } = await linked();
        expect(await run(liveProof([...FLAG, "--run", name]), h.deps)).toBe(0);
        expect(outcomeSection(h.get(PATH))).toContain(`- Run: ${name}\n`);
      },
    );
  },
);

describe.skipIf(SKIPPED_IN_CI)(
  "the outcome record contract: --run refuses what the Run line cannot hold",
  () => {
    it.each([
      { label: "empty", name: "" },
      { label: "uppercase", name: "Run-1" },
      { label: "underscored", name: "run_1" },
      { label: "spaced", name: "run 1" },
      { label: "dotted", name: "run.1" },
      { label: "65-character", name: "x".repeat(65) },
    ])("refuses the $label run name and writes nothing", async ({ name }) => {
      const { h } = await linked();
      const before = h.get(PATH);
      expect(await run(liveProof([...FLAG, "--run", name]), h.deps)).toBe(1);
      expect(h.err()).toMatch(/--run/);
      expect(h.get(PATH)).toBe(before);
      expect(ghWrites(h)).toHaveLength(0);
    });

    it.each([
      { label: "without a flag", argv: record(["--run", RUN]) },
      {
        label: "from a journal source",
        argv: withFlag(
          liveProof([...FLAG, "--run", RUN]),
          "--source",
          "journal",
        ),
      },
      {
        label: "as an experiment",
        argv: withFlag(
          liveProof([...FLAG, "--run", RUN]),
          "--kind",
          "experiment",
        ),
      },
      {
        label: "from an owner waiver",
        argv: withFlag(
          withFlag(
            liveProof([...FLAG, "--run", RUN]),
            "--source",
            "owner-waiver",
          ),
          "--evidence",
          WAIVER_URL,
        ),
      },
      {
        label: "as a release-gate clearance",
        argv: withFlag(
          liveProof([...FLAG, "--run", RUN]),
          "--source",
          "release-gate-clearance",
        ),
      },
    ])(
      "refuses --run on an outcome that is not a flag live run ($label) and writes nothing",
      async ({ argv }) => {
        const { h } = await linked();
        const before = h.get(PATH);
        expect(await run(argv, h.deps)).toBe(1);
        expect(h.err()).toMatch(/--run/);
        expect(h.get(PATH)).toBe(before);
        expect(ghWrites(h)).toHaveLength(0);
      },
    );
  },
);
