import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ProofDeps } from "./openbao-local-login-proof.js";
import { access, rm } from "node:fs/promises";
import { runLocalLoginProof } from "./openbao-local-login-live.js";

const captured = vi.hoisted(() => ({ deps: [] as ProofDeps[] }));

vi.mock("../config/index.js", () => ({
  findRoot: vi.fn(async () => "/repo"),
}));

vi.mock("../runtime/index.js", () => ({
  ProcessRunner: class {},
}));

vi.mock("node:fs/promises", () => ({
  access: vi.fn(async () => undefined),
  mkdtemp: vi.fn(async () => "/scratch/proof"),
  rm: vi.fn(async () => undefined),
}));

vi.mock("./openbao-local-login-stack.js", () => ({
  portListens: vi.fn(async () => false),
  waitForPort: vi.fn(async () => undefined),
}));

vi.mock("./openbao-local-login-proof.js", () => ({
  LocalLoginProof: class {
    constructor(deps: ProofDeps) {
      captured.deps.push(deps);
    }

    async run(): Promise<"planned"> {
      return "planned";
    }
  },
}));

function latestDeps(): ProofDeps {
  const deps = captured.deps.at(-1);
  if (deps === undefined) {
    throw new Error("the proof was not built");
  }
  return deps;
}

beforeEach(() => {
  captured.deps.length = 0;
  vi.mocked(rm).mockClear();
});

describe("runLocalLoginProof: the proof it builds", () => {
  test("runs the proof on the checkout root, with the apply flag it is given", async () => {
    const outcome = await runLocalLoginProof({
      apply: true,
      remove: false,
      print: vi.fn(),
    });

    const deps = latestDeps();
    expect(outcome).toBe("planned");
    expect(deps.root).toBe("/repo");
    expect(deps.apply).toBe(true);
    expect(deps.workdir).toBe("/scratch/proof");
  });

  test("builds the keeping ending when remove is not given", async () => {
    await runLocalLoginProof({ apply: false, remove: false, print: vi.fn() });

    expect(latestDeps().ending).toBe("keep");
  });

  test("builds the removing ending when remove is given", async () => {
    await runLocalLoginProof({ apply: false, remove: true, print: vi.fn() });

    expect(latestDeps().ending).toBe("remove");
  });

  test("sends the lines of the proof to the print it is given", async () => {
    const print = vi.fn();

    await runLocalLoginProof({ apply: false, remove: false, print });

    latestDeps().print("step 1 make-seal-key: seal key made");
    expect(print).toHaveBeenCalledWith("step 1 make-seal-key: seal key made");
  });

  test("refuses a values file that is not on disk, before it builds the proof", async () => {
    vi.mocked(access).mockRejectedValueOnce(new Error("ENOENT"));

    await expect(
      runLocalLoginProof({ apply: false, remove: false, print: vi.fn() }),
    ).rejects.toThrow(
      "The values file infra/environments/common/values/openbao.yaml is missing from /repo",
    );
    expect(captured.deps).toHaveLength(0);
  });

  test("removes the scratch folder it asks for, recursively and by force", async () => {
    await runLocalLoginProof({ apply: false, remove: false, print: vi.fn() });

    await latestDeps().remove("/scratch/proof");

    expect(rm).toHaveBeenCalledWith("/scratch/proof", {
      recursive: true,
      force: true,
    });
  });
});
