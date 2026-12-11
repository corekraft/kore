import { afterEach, beforeEach, expect, test, vi } from "vitest";

const guard = vi.hoisted(() => ({ run: vi.fn() }));

vi.mock("./guard.js", () => ({ guardHook: { run: guard.run } }));
vi.mock("../runtime/index.js", () => ({
  GitLocationCache: class {},
  ProcessRunner: class {},
  nodeFileSystem: {},
  nodeLinks: {},
  readStdin: vi.fn(),
  resolveRoot: vi.fn(),
  systemClock: {},
  systemHostLoad: {},
  systemIds: {},
}));

const savedArgv = process.argv;
const savedExitCode = process.exitCode;
let stderr: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  guard.run.mockReset();
  process.exitCode = undefined;
  stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
});

afterEach(() => {
  process.argv = savedArgv;
  process.exitCode = savedExitCode;
  vi.restoreAllMocks();
});

async function startGuardBundle(argv: string[]) {
  process.argv = ["node", "/bundle/harness-guard.mjs", ...argv];
  vi.resetModules();
  await import("./guard-only.js");
}

test("runs the guard for hook guard and exits with the code the guard returns", async () => {
  guard.run.mockResolvedValue(2);

  await startGuardBundle(["hook", "guard"]);

  expect(guard.run).toHaveBeenCalledTimes(1);
  expect(process.exitCode).toBe(2);
});

test("passes --strict through to the guard", async () => {
  guard.run.mockResolvedValue(0);

  await startGuardBundle(["hook", "guard", "--strict"]);

  expect(guard.run.mock.calls[0]?.[0]).toMatchObject({
    options: { strict: true },
  });
});

test("refuses any other command, names the full bundle, and never runs the guard", async () => {
  await startGuardBundle(["hook", "feedback", "stop"]);

  expect(guard.run).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
  expect(stderr.mock.calls.join("")).toMatch(/skills\/bin\/harness\.mjs/);
});

test("refuses a flag the guard does not take, and never runs the guard", async () => {
  await startGuardBundle(["hook", "guard", "--json"]);

  expect(guard.run).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});
