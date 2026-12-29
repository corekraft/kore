import { describe, expect, test, vi } from "vitest";
import { runChainCommand } from "./openbao-local-chain-command.js";
import {
  openChainRecord,
  chainStateRoot,
} from "./openbao-local-chain-record.js";
import {
  realChainDeps,
  realCurrentContext,
} from "./openbao-local-chain-wire.js";
import { loadRepository } from "../config/index.js";
import { nodeFiles } from "./openbao-local-login-live.js";
import { runChainMain } from "./openbao-local-chain-main.js";

vi.mock("../config/index.js", () => ({
  findRoot: vi.fn(async () => "/repo"),
  loadRepository: vi.fn(async () => ({ environment: { name: "local" } })),
}));

vi.mock("../runtime/index.js", () => ({
  ProcessRunner: class {},
}));

vi.mock("./openbao-local-chain-command.js", () => ({
  runChainCommand: vi.fn(async () => 0),
}));

vi.mock("./openbao-local-chain-record.js", () => ({
  chainStateRoot: vi.fn((root: string) => `${root}/.kore/openbao-local-chain`),
  openChainRecord: vi.fn(async () => ({})),
}));

vi.mock("./openbao-local-chain-wire.js", () => ({
  realChainDeps: vi.fn(() => ({})),
  realCurrentContext: vi.fn(async () => "k3d-kore-local"),
}));

vi.mock("./openbao-local-login-live.js", () => ({
  nodeFiles: { marker: true },
}));

describe("runChainMain", () => {
  test("passes the arguments to the command, and returns the exit code it gives", async () => {
    vi.mocked(runChainCommand).mockResolvedValueOnce(1);

    const code = await runChainMain(["--apply"]);

    expect(code).toBe(1);
    expect(runChainCommand).toHaveBeenCalledWith(
      ["--apply"],
      expect.objectContaining({ loadRepository: expect.any(Function) }),
    );
  });

  test("loads the local environment from the checkout root when the command asks for the repository", async () => {
    vi.mocked(runChainCommand).mockImplementationOnce(async (_args, deps) => {
      await deps.loadRepository();
      return 0;
    });

    await runChainMain(["--apply"]);

    expect(loadRepository).toHaveBeenCalledWith("local", "/repo");
  });

  test("opens the chain record under the checkout root, with the file adapter", async () => {
    vi.mocked(runChainCommand).mockImplementationOnce(async (_args, deps) => {
      await deps.openRecord();
      return 0;
    });

    await runChainMain(["--apply"]);

    expect(chainStateRoot).toHaveBeenCalledWith("/repo");
    expect(openChainRecord).toHaveBeenCalledWith(
      "/repo/.kore/openbao-local-chain",
      nodeFiles,
    );
  });

  test("builds the real steps from the loaded repository, the checkout root and the state root", async () => {
    vi.mocked(runChainCommand).mockImplementationOnce(async (_args, deps) => {
      deps.buildDeps({ environment: { name: "local" } } as never);
      return 0;
    });

    await runChainMain(["--apply"]);

    expect(realChainDeps).toHaveBeenCalledWith(
      expect.objectContaining({
        root: "/repo",
        stateRoot: "/repo/.kore/openbao-local-chain",
      }),
    );
    expect(realCurrentContext).not.toHaveBeenCalled();
  });
});
