import { beforeEach, expect, test, vi } from "vitest";
import {
  registryAddress,
  registryPullSecret,
  withSecretsRedacted,
  type RegistryCredential,
} from "./registry-auth.js";
import { fakeRepository, fakeRunner } from "./images-support.js";
import { applyRegistryPullSecret } from "./registry-pull-secret.js";

vi.mock("./registry-auth.js");

const read: RegistryCredential = {
  username: "kore-read-abcd",
  password: "NEW-READ",
};

beforeEach(() => {
  vi.mocked(registryAddress).mockReturnValue("10.96.0.50:5000");
  vi.mocked(registryPullSecret).mockReturnValue({
    metadata: { name: "kore-registry-read" },
  } as ReturnType<typeof registryPullSecret>);
  vi.mocked(withSecretsRedacted).mockImplementation(
    async (_secrets, operation) => await operation(),
  );
});

test("applies the pull Secret to the given namespace, in the configured context, with the Secret sent through stdin", async () => {
  const { runner, run } = fakeRunner();

  await applyRegistryPullSecret(
    fakeRepository({ kubeContext: "k3d-other" }),
    runner,
    "reference",
    read,
  );

  expect(run).toHaveBeenCalledExactlyOnceWith(
    "kubectl",
    [
      "--context",
      "k3d-other",
      "apply",
      "--server-side",
      "--field-manager=kore-app",
      "--force-conflicts",
      "--filename=-",
    ],
    {
      capture: true,
      input: JSON.stringify({
        apiVersion: "v1",
        kind: "List",
        items: [{ metadata: { name: "kore-registry-read" } }],
      }),
    },
  );
});

test("builds the Secret from the registry address of the environment and the given read credential, for the given namespace", async () => {
  const { runner } = fakeRunner();
  const repository = fakeRepository();

  await applyRegistryPullSecret(repository, runner, "reference", read);

  expect(registryAddress).toHaveBeenCalledWith(repository);
  expect(registryPullSecret).toHaveBeenCalledWith(
    "10.96.0.50:5000",
    read,
    "reference",
  );
});

test("runs the apply only inside the redaction of the read password, so a failure is redacted", async () => {
  const { runner, run } = fakeRunner();
  vi.mocked(withSecretsRedacted).mockImplementationOnce(async () => undefined);

  await applyRegistryPullSecret(fakeRepository(), runner, "reference", read);

  expect(withSecretsRedacted).toHaveBeenCalledWith(
    ["NEW-READ"],
    expect.any(Function),
  );
  expect(run).not.toHaveBeenCalled();
});

test("keeps the read password out of the kubectl arguments", async () => {
  const { runner, run } = fakeRunner();

  await applyRegistryPullSecret(fakeRepository(), runner, "reference", read);

  const [, args] = run.mock.calls[0] ?? [];
  expect(args?.join(" ")).not.toContain(read.password);
});
