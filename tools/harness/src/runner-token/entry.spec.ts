import { beforeEach, expect, it, vi } from "vitest";
import { runnerTokenCommand } from "./command.js";

vi.mock("./command.js", () => ({ runnerTokenCommand: vi.fn() }));
vi.mock("../runtime/index.js", () => ({ nodeFileSystem: {} }));

beforeEach(() => {
  vi.clearAllMocks();
  process.exitCode = undefined;
});

it("runs the program with its arguments and keeps its exit code", async () => {
  vi.mocked(runnerTokenCommand).mockResolvedValue(2);

  await import("./entry.js");

  expect(runnerTokenCommand).toHaveBeenCalledWith(
    process.argv.slice(2),
    expect.objectContaining({ env: process.env }),
  );
  expect(process.exitCode).toBe(2);
  process.exitCode = undefined;
});
