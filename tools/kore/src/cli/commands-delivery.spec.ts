import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  evaluateApp,
  gitAppSource,
  type EvalReport,
} from "../delivery/index.js";
import { evalCommand } from "./commands-delivery.js";
import { fakeContext, parsedArgs, sharedRunner } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("node:fs/promises");
vi.mock("../delivery/index.js");
vi.mock("./output.js");

const digest = `sha256:${"a".repeat(64)}`;
const flags = {
  base: "main",
  version: "1.2.3+abc1234",
  digest,
  today: "2026-11-23",
};

const report: EvalReport = {
  verdict: "pass",
  version: "1.2.3+abc1234",
  digest,
  failures: [],
  warnings: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(sharedRunner, "run").mockResolvedValue({
    stdout: "/work/leads\n\n",
    stderr: "",
    code: 0,
  });
  vi.mocked(evaluateApp).mockResolvedValue(report);
  vi.mocked(gitAppSource).mockReturnValue({
    flagsText: async () => undefined,
    baseFlagsText: async () => undefined,
    trackedPaths: async () => [],
    changedPaths: async () => [],
    changes: async () => [],
    headText: async () => "",
    headMessage: async () => "",
    headSha: async () => "",
    commits: async () => [],
  });
});

describe("eval refuses an invocation it cannot evaluate, naming what to add", () => {
  test("without an application directory it names the whole command", async () => {
    await expect(
      evalCommand(fakeContext({ parsed: parsedArgs(flags) })),
    ).rejects.toThrow(
      "eval needs the app directory: kore eval <dir> --base <ref> --version <semver>+<sha> --digest sha256:<hex>",
    );
    expect(evaluateApp).not.toHaveBeenCalled();
  });

  test("without --base it names the commit the candidate is compared with", async () => {
    const { base: _base, ...withoutBase } = flags;
    await expect(
      evalCommand(
        fakeContext({ parsed: parsedArgs(withoutBase, ["/work/leads"]) }),
      ),
    ).rejects.toThrow(
      "eval needs --base <ref>, the commit the candidate is compared with",
    );
  });

  test("without --version it names the version form", async () => {
    const { version: _version, ...withoutVersion } = flags;
    await expect(
      evalCommand(
        fakeContext({ parsed: parsedArgs(withoutVersion, ["/work/leads"]) }),
      ),
    ).rejects.toThrow(
      "eval needs --version <semver>+<sha>, such as 1.2.3+abc1234",
    );
  });

  test("without --digest it names the image digest it needs", async () => {
    const { digest: _digest, ...withoutDigest } = flags;
    await expect(
      evalCommand(
        fakeContext({ parsed: parsedArgs(withoutDigest, ["/work/leads"]) }),
      ),
    ).rejects.toThrow(
      "eval needs --digest sha256:<hex> of the candidate image",
    );
  });
});

test("a passing eval prints its report as JSON and exits 0", async () => {
  const code = await evalCommand(
    fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]) }),
  );
  expect(code).toBe(0);
  expect(print).toHaveBeenCalledWith(report, true);
});

test("a failing eval prints its report and exits 1, so the pipeline stops", async () => {
  const failed: EvalReport = {
    ...report,
    verdict: "fail",
    failures: [
      "flag leads.new-checkout: default must be false; every flag ships off",
    ],
  };
  vi.mocked(evaluateApp).mockResolvedValue(failed);
  const code = await evalCommand(
    fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]) }),
  );
  expect(code).toBe(1);
  expect(print).toHaveBeenCalledWith(failed, true);
});

test("the repository is read through git with the runner, the base and the app directory", async () => {
  const context = fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]) });
  await evalCommand(context);
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({
      runner: context.runner,
      dir: "/work/leads",
      base: "main",
    }),
  );
});

test("the candidate's version, digest and --today date are passed to the evaluation", async () => {
  await evalCommand(
    fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]) }),
  );
  expect(evaluateApp).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      version: "1.2.3+abc1234",
      digest,
      published: undefined,
      today: "2026-11-23",
    }),
  );
});

test("an eval without --plaintext-scan passes no scan input, so the scan does not run", async () => {
  await evalCommand(
    fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]) }),
  );
  expect(
    vi.mocked(evaluateApp).mock.calls[0]?.[1].plaintextScan,
  ).toBeUndefined();
});

test("--plaintext-scan passes the command's runner and the app directory to the scan", async () => {
  const context = fakeContext({
    parsed: parsedArgs({ ...flags, "plaintext-scan": true }, ["/work/leads"]),
  });
  await evalCommand(context);
  expect(evaluateApp).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      plaintextScan: { runner: context.runner, dir: "/work/leads" },
    }),
  );
});

test("--identity-source tells the evaluation to accept an Identity-test trailer", async () => {
  await evalCommand(
    fakeContext({
      parsed: parsedArgs({ ...flags, "identity-source": true }, [
        "/work/leads",
      ]),
    }),
  );
  expect(evaluateApp).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ identitySource: true }),
  );
});

test("an eval without --carries-plan is not the carrier, so it attests the empty plan", async () => {
  await evalCommand(
    fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]) }),
  );
  expect(evaluateApp).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ carriesPlan: false }),
  );
});

test("--carries-plan marks the carrier, and the N-1 steps come from flags while the scratch URL comes from the environment", async () => {
  const before = process.env.KORE_EVAL_SCRATCH_DATABASE_URL;
  process.env.KORE_EVAL_SCRATCH_DATABASE_URL = "scratch-database-placeholder";
  try {
    const context = fakeContext({
      parsed: parsedArgs(
        {
          ...flags,
          "carries-plan": true,
          "n1-apply": "/eval/apply-migrations",
          "n1-previous-suite": "/eval/previous-suite",
        },
        ["/work/leads"],
      ),
    });
    await evalCommand(context);
    expect(evaluateApp).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        carriesPlan: true,
        n1: {
          runner: context.runner,
          dir: "/work/leads",
          baseEnv: process.env,
          apply: "/eval/apply-migrations",
          previousSuite: "/eval/previous-suite",
          databaseUrl: "scratch-database-placeholder",
        },
      }),
    );
  } finally {
    if (before === undefined) {
      delete process.env.KORE_EVAL_SCRATCH_DATABASE_URL;
    } else {
      process.env.KORE_EVAL_SCRATCH_DATABASE_URL = before;
    }
  }
});

test("--n1-result carries the result of the n1 job to the check, and an eval without it passes none", async () => {
  await evalCommand(
    fakeContext({
      parsed: parsedArgs(
        { ...flags, "carries-plan": true, "n1-result": "success" },
        ["/work/leads"],
      ),
    }),
  );
  expect(vi.mocked(evaluateApp).mock.calls[0]?.[1].n1?.result).toBe("success");
  await evalCommand(
    fakeContext({
      parsed: parsedArgs({ ...flags, "carries-plan": true }, ["/work/leads"]),
    }),
  );
  expect(vi.mocked(evaluateApp).mock.calls[1]?.[1].n1?.result).toBeUndefined();
});

test("the N-1 inputs that were not given are passed as undefined, so the check names them as missing", async () => {
  const before = process.env.KORE_EVAL_SCRATCH_DATABASE_URL;
  delete process.env.KORE_EVAL_SCRATCH_DATABASE_URL;
  try {
    await evalCommand(
      fakeContext({
        parsed: parsedArgs({ ...flags, "carries-plan": true }, ["/work/leads"]),
      }),
    );
    expect(evaluateApp).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        n1: expect.objectContaining({
          apply: undefined,
          previousSuite: undefined,
          databaseUrl: undefined,
        }),
      }),
    );
  } finally {
    if (before !== undefined) {
      process.env.KORE_EVAL_SCRATCH_DATABASE_URL = before;
    }
  }
});

test("--published is read as a JSON map of version to digest", async () => {
  vi.mocked(readFile).mockResolvedValue(
    `{"1.2.2+def5678": "sha256:${"b".repeat(64)}"}`,
  );
  await evalCommand(
    fakeContext({
      parsed: parsedArgs({ ...flags, published: "published.json" }, [
        "/work/leads",
      ]),
    }),
  );
  expect(readFile).toHaveBeenCalledWith("published.json", "utf8");
  expect(evaluateApp).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      published: { "1.2.2+def5678": `sha256:${"b".repeat(64)}` },
    }),
  );
});

test("--published that is not a JSON object of strings is refused, naming the shape it needs", async () => {
  vi.mocked(readFile).mockResolvedValue('["1.2.2+def5678"]');
  await expect(
    evalCommand(
      fakeContext({
        parsed: parsedArgs({ ...flags, published: "published.json" }, [
          "/work/leads",
        ]),
      }),
    ),
  ).rejects.toThrow(
    'eval: --published published.json must be a JSON object of version to digest, such as {"1.2.2+def5678": "sha256:<hex>"}',
  );
  expect(evaluateApp).not.toHaveBeenCalled();
});
