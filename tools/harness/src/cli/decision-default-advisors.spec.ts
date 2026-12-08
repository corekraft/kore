import { beforeEach, expect, it, vi } from "vitest";
import { decisionStartAdvisorOn, runAdvisors } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { CommandError } from "../runtime/index.js";
import { advisorPortsOf } from "./decision-advisor-ports.js";
import { startAdvisors } from "./decision-default-advisors.js";
import { context, DUE, REPO, ROOT } from "./decision-default-support.js";

vi.mock("../decision/index.js", () => ({
  decisionStartAdvisorOn: vi.fn(),
  runAdvisors: vi.fn(),
}));
vi.mock("./decision-advisor-ports.js", () => ({ advisorPortsOf: vi.fn() }));
vi.mock("./decision-default-commands.js", () => ({
  decisionDefaultCommands: {},
}));
vi.mock("./decision-default-ports.js", () => ({}));
vi.mock("./decision-default-reads.js", () => ({}));
vi.mock("./ledger-commands.js", () => ({}));
vi.mock("./poll-helpers.js", () => ({}));

const STARTED = { "start-advisors": true };
const LEDGER = { ledger: "shared" } as never;
const PORTS = { ports: "advisor" } as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(decisionStartAdvisorOn).mockResolvedValue(true);
  vi.mocked(advisorPortsOf).mockReturnValue(PORTS);
  vi.mocked(runAdvisors).mockResolvedValue([]);
});

it("does nothing and succeeds while decision-start-advisor is off", async () => {
  vi.mocked(decisionStartAdvisorOn).mockResolvedValue(false);
  expect(await startAdvisors(context(STARTED).ctx, REPO, LEDGER, DUE, [])).toBe(
    true,
  );
  expect(runAdvisors).not.toHaveBeenCalled();
});

it.each([{}, { ...STARTED, "dry-run": true }])(
  "starts nothing and reads no flag with the options %j",
  async (options) => {
    const { ctx } = context(options);
    expect(await startAdvisors(ctx, REPO, LEDGER, DUE, [])).toBe(true);
    expect(decisionStartAdvisorOn).not.toHaveBeenCalled();
    expect(runAdvisors).not.toHaveBeenCalled();
  },
);

it("runs the advisors over the decisions and prints each line", async () => {
  vi.mocked(runAdvisors).mockResolvedValue([
    { text: "#7 started", failed: false },
  ]);
  const { ctx, deps } = context(STARTED);
  deps.root.mockResolvedValue(ROOT);
  expect(await startAdvisors(ctx, REPO, LEDGER, DUE, [])).toBe(true);
  expect(runAdvisors).toHaveBeenCalledWith(PORTS, DUE, []);
  expect(deps.stdout).toHaveBeenCalledWith("#7 started\n");
});

it("prints a failed line on stderr and fails", async () => {
  vi.mocked(runAdvisors).mockResolvedValue([{ text: "#7 no", failed: true }]);
  const { ctx, deps } = context(STARTED);
  expect(await startAdvisors(ctx, REPO, LEDGER, DUE, [])).toBe(false);
  expect(deps.stderr).toHaveBeenCalledWith("#7 no\n");
  expect(deps.stdout).not.toHaveBeenCalled();
});

it("keeps stdout for the object under --json", async () => {
  vi.mocked(runAdvisors).mockResolvedValue([{ text: "#7 ok", failed: false }]);
  const { ctx, deps } = context(STARTED, true);
  await startAdvisors(ctx, REPO, LEDGER, DUE, []);
  expect(deps.stdout).not.toHaveBeenCalled();
  expect(deps.stderr).toHaveBeenCalledWith("#7 ok\n");
});

it.each([new FlagError("bad overlay"), new CommandError("bad record")])(
  "fails with the message of an expected error ($message)",
  async (error) => {
    vi.mocked(runAdvisors).mockRejectedValue(error);
    const { ctx, deps } = context(STARTED);
    expect(await startAdvisors(ctx, REPO, LEDGER, DUE, [])).toBe(false);
    expect(deps.stderr).toHaveBeenCalledWith(`${error.message}\n`);
  },
);

it("rethrows an unexpected error", async () => {
  vi.mocked(runAdvisors).mockRejectedValue(new TypeError("bug"));
  await expect(
    startAdvisors(context(STARTED).ctx, REPO, LEDGER, DUE, []),
  ).rejects.toThrow("bug");
});
