import { beforeEach, describe, expect, it, vi } from "vitest";
import { cliBuilt } from "../judge/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { koreLedgerCopy } from "./ledger-copy-kore.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  cliBuilt: vi.fn(),
}));

const ROOT = "/repo";
const KORE_CLI = "/repo/tools/kore/dist/src/cli/cli.js";

function scripted(code: number, stderr = "") {
  return {
    run: vi.fn<Runner["run"]>(() =>
      Promise.resolve({ stdout: "", stderr, code }),
    ),
  };
}

beforeEach(() => {
  vi.mocked(cliBuilt).mockResolvedValue(true);
});

describe("koreLedgerCopy calls kore's backup ledger-copy through the injected runner", () => {
  it("passes the environment as a flag and the ledger on stdin, from the root", async () => {
    const runner = scripted(0);

    await koreLedgerCopy(runner, ROOT, "vps").copy('{"kind":"x"}\n');

    expect(runner.run).toHaveBeenCalledWith(
      "node",
      [KORE_CLI, "backup", "ledger-copy", "--environment", "vps"],
      { cwd: ROOT, input: '{"kind":"x"}\n' },
    );
  });

  it("refuses with the build command, before any run, while kore is not built", async () => {
    vi.mocked(cliBuilt).mockResolvedValue(false);
    const runner = scripted(0);

    await expect(
      koreLedgerCopy(runner, ROOT, "vps").copy("{}\n"),
    ).rejects.toThrow(
      `kore is not built in ${ROOT} (tools/kore/dist/src/cli/cli.js is missing); the stage ledger copy runs kore backup ledger-copy --environment vps, so build kore with npm --prefix tools/kore run build, then rerun harness ledger copy`,
    );
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("throws a CommandError naming the command, its exit code and its stderr when kore fails", async () => {
    const runner = scripted(2, "backup ledger-copy: no backup target\n");

    const failure = koreLedgerCopy(runner, ROOT, "vps").copy("{}\n");

    await expect(failure).rejects.toBeInstanceOf(CommandError);
    await expect(failure).rejects.toThrow(
      "kore backup ledger-copy --environment vps exited 2: backup ledger-copy: no backup target; the stage ledger was not copied. Fix the cause named above, then rerun harness ledger copy",
    );
  });
});
