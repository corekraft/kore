import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { platformRender } from "./render.js";
import { baselineHash, renderBaselineHash } from "./render-baseline.js";

vi.mock("./render.js");

const commit = "0123456789abcdef0123456789abcdef01234567";
const otherCommit = "89abcdef0123456789abcdef0123456789abcdef";
const runner = {} as Runner;

function repositoryWith(components: { name: string }[]): Repository {
  return {
    environment: { name: "vps" },
    catalog: { components },
  } as unknown as Repository;
}

test("gives the same hash for one render at two commits, because the commit is a placeholder", () => {
  expect(baselineHash(`revision: ${commit}\n`, commit)).toBe(
    baselineHash(`revision: ${otherCommit}\n`, otherCommit),
  );
});

test("gives a different hash when a byte other than the commit changes", () => {
  expect(baselineHash("replicas: 1\n", commit)).not.toBe(
    baselineHash("replicas: 2\n", commit),
  );
});

test("refuses an environment whose DNS component fails to render, and names the environment and the cause", async () => {
  const repository = repositoryWith([{ name: "kore-platform-dns" }]);
  vi.mocked(platformRender).mockRejectedValueOnce(
    new CommandError("helm", ["template"], {
      stdout: "",
      stderr: "helm exited 1",
      code: 1,
    }),
  );
  await expect(
    renderBaselineHash(repository, runner, commit, "/unused"),
  ).rejects.toThrow(/vps.*helm exited 1/);
});

test("rethrows a bug in the render unchanged, so it is not reported as a failed render", async () => {
  const repository = repositoryWith([{ name: "kore-platform-dns" }]);
  const bug = new TypeError("cannot read a value of undefined");
  vi.mocked(platformRender).mockRejectedValueOnce(bug);
  await expect(
    renderBaselineHash(repository, runner, commit, "/unused"),
  ).rejects.toBe(bug);
});

test("refuses an environment with no DNS component, and names the component it needs", async () => {
  const repository = repositoryWith([{ name: "grafana" }]);
  await expect(
    renderBaselineHash(repository, runner, commit, "/unused"),
  ).rejects.toThrow(/kore-platform-dns/);
  expect(platformRender).not.toHaveBeenCalled();
});
