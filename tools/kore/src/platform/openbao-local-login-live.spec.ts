import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ProofDeps } from "./openbao-local-login-proof.js";
import { access, chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { runLocalLoginProof } from "./openbao-local-login-live.js";

const captured = vi.hoisted(() => ({ deps: [] as ProofDeps[] }));
const stateDirectory = "/repo/.kore/openbao-local-login";

vi.mock("../config/index.js", () => ({
  findRoot: vi.fn(async () => "/repo"),
}));

vi.mock("../runtime/index.js", () => ({
  ProcessRunner: class {},
}));

vi.mock("node:fs/promises", () => ({
  access: vi.fn(async () => undefined),
  chmod: vi.fn(async () => undefined),
  mkdir: vi.fn(async () => undefined),
  readFile: vi.fn(async () => ""),
  rm: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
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
  vi.mocked(mkdir).mockClear();
  vi.mocked(chmod).mockClear();
  vi.mocked(writeFile).mockClear();
});

describe("runLocalLoginProof: the proof it builds", () => {
  test("runs the proof on the checkout root, with the apply flag it is given", async () => {
    const outcome = await runLocalLoginProof({
      apply: true,
      print: vi.fn(),
    });

    const deps = latestDeps();
    expect(outcome).toBe("planned");
    expect(deps.root).toBe("/repo");
    expect(deps.apply).toBe(true);
    expect(deps.stateDirectory).toBe(stateDirectory);
  });

  test("passes the stop after the first login to the proof", async () => {
    await runLocalLoginProof({
      apply: true,
      print: vi.fn(),
      stopAfterLogin: true,
    });

    expect(latestDeps().stopAfterLogin).toBe(true);
  });

  test("sends the lines of the proof to the print it is given", async () => {
    const print = vi.fn();

    await runLocalLoginProof({ apply: false, print });

    latestDeps().print("step 1 make-seal-key: seal key made");
    expect(print).toHaveBeenCalledWith("step 1 make-seal-key: seal key made");
  });

  test("refuses a values file that is not on disk, before it builds the proof", async () => {
    vi.mocked(access).mockRejectedValueOnce(new Error("ENOENT"));

    await expect(
      runLocalLoginProof({ apply: false, print: vi.fn() }),
    ).rejects.toThrow(
      "The values file infra/environments/common/values/openbao.yaml is missing from /repo",
    );
    expect(captured.deps).toHaveLength(0);
  });
});

describe("runLocalLoginProof: the state directory on disk", () => {
  test("makes the state directory with mode 0700, and sets that mode on it", async () => {
    await runLocalLoginProof({ apply: false, print: vi.fn() });

    await latestDeps().files.makeDirectory(stateDirectory);

    expect(mkdir).toHaveBeenCalledWith(stateDirectory, {
      recursive: true,
      mode: 0o700,
    });
    expect(chmod).toHaveBeenCalledWith(stateDirectory, 0o700);
  });

  test("writes the record with mode 0600", async () => {
    await runLocalLoginProof({ apply: false, print: vi.fn() });

    await latestDeps().files.write(`${stateDirectory}/record.json`, "{}");

    expect(writeFile).toHaveBeenCalledWith(
      `${stateDirectory}/record.json`,
      "{}",
      { mode: 0o600 },
    );
  });

  test("removes the state directory recursively and by force", async () => {
    await runLocalLoginProof({ apply: false, print: vi.fn() });

    await latestDeps().files.remove(stateDirectory);

    expect(rm).toHaveBeenCalledWith(stateDirectory, {
      recursive: true,
      force: true,
    });
  });
});
