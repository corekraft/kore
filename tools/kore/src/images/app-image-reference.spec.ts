import { expect, test, vi } from "vitest";
import { registryPlan } from "../config/index.js";
import { asFake, fakeRepository } from "./images-support.js";
import { appImageReference } from "./app-image-reference.js";

vi.mock("../config/index.js");

const digest = `sha256:${"d".repeat(64)}`;

function registryAt(address: string): void {
  vi.mocked(registryPlan).mockReturnValue(asFake({ address }));
}

test("the in-cluster reference holds the registry address, then the repository path, then the digest", () => {
  registryAt("10.96.0.50:5000");

  const reference = appImageReference(fakeRepository(), {
    repository: "ghcr.io/corekraft/undercurrent/bff",
    digest,
  });

  expect(reference).toBe(
    `10.96.0.50:5000/corekraft/undercurrent/bff@${digest}`,
  );
});

test("the reference takes its registry address from the environment's registry plan, not from the lock", () => {
  registryAt("registry.kore.internal:5443");
  const repository = fakeRepository();

  const reference = appImageReference(repository, {
    repository: "ghcr.io/corekraft/undercurrent/frontend",
    digest,
  });

  expect(registryPlan).toHaveBeenCalledWith(repository.environment);
  expect(reference).toBe(
    `registry.kore.internal:5443/corekraft/undercurrent/frontend@${digest}`,
  );
});

test("a repository on another host is refused, and the refusal names the repository and the correction", () => {
  registryAt("10.96.0.50:5000");

  expect(() =>
    appImageReference(fakeRepository(), {
      repository: "docker.io/corekraft/undercurrent/bff",
      digest,
    }),
  ).toThrow(
    "app image repository docker.io/corekraft/undercurrent/bff is not on ghcr.io; rewrite it in the app image lock as ghcr.io/<owner>/<name>/<component>",
  );
});

test("a host that only starts with ghcr.io is refused, because the prefix must end at a slash", () => {
  registryAt("10.96.0.50:5000");

  expect(() =>
    appImageReference(fakeRepository(), {
      repository: "ghcr.io.example.com/corekraft/undercurrent/bff",
      digest,
    }),
  ).toThrow(/is not on ghcr\.io; rewrite it/);
});
