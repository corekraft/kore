import { beforeEach, expect, test, vi } from "vitest";
import { gitAppSource, n1Range } from "../delivery/index.js";
import { fakeContext, parsedArgs } from "./cli-support.js";
import { n1Command } from "./commands-n1.js";
import { print } from "./output.js";

vi.mock("../delivery/index.js");
vi.mock("./output.js");

const flags = {
  base: "7d1b8d7d",
  apply: "scripts/apply-migrations.sh",
  "previous-suite": "scripts/previous-suite.sh",
};
const source = { changes: async () => [] };

let scratch: string | undefined;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(gitAppSource).mockReturnValue(source as never);
  vi.mocked(n1Range).mockResolvedValue({ ran: true, failures: [] });
  scratch = process.env.KORE_EVAL_SCRATCH_DATABASE_URL;
  process.env.KORE_EVAL_SCRATCH_DATABASE_URL = "scratch-database-placeholder";
  return () => {
    if (scratch === undefined) {
      delete process.env.KORE_EVAL_SCRATCH_DATABASE_URL;
    } else {
      process.env.KORE_EVAL_SCRATCH_DATABASE_URL = scratch;
    }
  };
});

test("n1 without the app directory says what to add and runs nothing", async () => {
  await expect(
    n1Command(fakeContext({ parsed: parsedArgs(flags) })),
  ).rejects.toThrow(
    "n1 needs the app directory: kore n1 <dir> --base <ref> --apply <executable> --previous-suite <executable>",
  );
  expect(n1Range).not.toHaveBeenCalled();
});

test("n1 without --base says what to add and runs nothing", async () => {
  await expect(
    n1Command(
      fakeContext({ parsed: parsedArgs({ apply: flags.apply }, ["app"]) }),
    ),
  ).rejects.toThrow(
    "n1 needs --base <ref>, the commit the previous release was built from",
  );
  expect(n1Range).not.toHaveBeenCalled();
});

test("the range is read through git from the base, and the check gets the base commit, the two executables and the scratch URL", async () => {
  const context = fakeContext({ parsed: parsedArgs(flags, ["/work/app"]) });
  await n1Command(context);
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({
      runner: context.runner,
      dir: "/work/app",
      base: "7d1b8d7d",
    }),
  );
  expect(n1Range).toHaveBeenCalledWith(source, {
    runner: context.runner,
    dir: "/work/app",
    baseEnv: expect.objectContaining({ N1_BASE_COMMIT: "7d1b8d7d" }),
    apply: "/work/app/scripts/apply-migrations.sh",
    previousSuite: "/work/app/scripts/previous-suite.sh",
    databaseUrl: "scratch-database-placeholder",
  });
});

test("an executable that is not given is passed as undefined, so the check names it as missing", async () => {
  await n1Command(
    fakeContext({
      parsed: parsedArgs({ base: "7d1b8d7d" }, ["/work/app"]),
    }),
  );
  expect(n1Range).toHaveBeenCalledWith(
    source,
    expect.objectContaining({ apply: undefined, previousSuite: undefined }),
  );
});

test("a passing check prints its verdict and exits 0", async () => {
  const code = await n1Command(
    fakeContext({ parsed: parsedArgs(flags, ["/work/app"]) }),
  );
  expect(code).toBe(0);
  expect(print).toHaveBeenCalledWith(
    { verdict: "pass", ran: true, failures: [] },
    true,
  );
});

test("a range with no migration prints that nothing ran and exits 0", async () => {
  vi.mocked(n1Range).mockResolvedValue({ ran: false, failures: [] });
  const code = await n1Command(
    fakeContext({ parsed: parsedArgs(flags, ["/work/app"]) }),
  );
  expect(code).toBe(0);
  expect(print).toHaveBeenCalledWith(
    { verdict: "pass", ran: false, failures: [] },
    true,
  );
});

test("a failing check prints its failures and exits 1, so the job is red", async () => {
  vi.mocked(n1Range).mockResolvedValue({
    ran: true,
    failures: ["N-1 check: the previous release's suite failed (exit 1): x"],
  });
  const code = await n1Command(
    fakeContext({ parsed: parsedArgs(flags, ["/work/app"]) }),
  );
  expect(code).toBe(1);
  expect(print).toHaveBeenCalledWith(
    {
      verdict: "fail",
      ran: true,
      failures: ["N-1 check: the previous release's suite failed (exit 1): x"],
    },
    true,
  );
});
