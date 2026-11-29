// The hook client's entry: it hands the command line and the real adapters to clientMain, then writes what comes back and exits with its code. Both are mocks.
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("./client-io.js", () => ({ clientIo: vi.fn() }));
vi.mock("./client-main.js", () => ({ clientMain: vi.fn() }));

const savedArgv = process.argv;
const savedExitCode = process.exitCode;

const out: string[] = [];
const err: string[] = [];

beforeEach(() => {
  process.exitCode = undefined;
  out.length = 0;
  err.length = 0;
  vi.spyOn(process.stdout, "write").mockImplementation((text) => {
    out.push(String(text));
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((text) => {
    err.push(String(text));
    return true;
  });
});

afterEach(() => {
  process.argv = savedArgv;
  process.exitCode = savedExitCode;
});

/** Imports the entry fresh, with the command line and what clientMain returns set beforehand. */
async function startClient(argv: string[], output: object) {
  process.argv = ["node", "/bundle/hook-client.mjs", ...argv];
  vi.resetModules();
  const io = await import("./client-io.js");
  const main = await import("./client-main.js");
  vi.mocked(io.clientIo).mockReturnValue({ tag: "io" } as never);
  vi.mocked(main.clientMain).mockResolvedValue(
    output as Awaited<ReturnType<typeof main.clientMain>>,
  );
  await import("./client-entry.js");
  return main.clientMain;
}

test("the entry hands clientMain the command line after the script name, and the real adapters", async () => {
  const clientMain = await startClient(["/repo/harness.mjs", "hook", "guard"], {
    code: 0,
    stdout: "",
    stderr: "",
  });

  expect(clientMain).toHaveBeenCalledWith(
    ["/repo/harness.mjs", "hook", "guard"],
    { tag: "io" },
  );
});

test("the entry writes the output it got back and exits with its code", async () => {
  await startClient(["/repo/harness.mjs", "hook", "guard"], {
    code: 2,
    stdout: "out\n",
    stderr: "blocked\n",
  });

  expect(out).toEqual(["out\n"]);
  expect(err).toEqual(["blocked\n"]);
  expect(process.exitCode).toBe(2);
});
