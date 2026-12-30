import { describe, expect, test, vi } from "vitest";
import { refuseMissingValues } from "./openbao-local-login-values.js";

describe("refuseMissingValues", () => {
  test("accepts when every values file of the release is on disk", async () => {
    await expect(
      refuseMissingValues("/repo", async () => true),
    ).resolves.toBeUndefined();
  });

  test("names the values file that is missing, and checks each file under the root", async () => {
    const exists = vi.fn(
      async (path: string) => !path.endsWith("openbao-operator-login.yaml"),
    );

    await expect(refuseMissingValues("/repo", exists)).rejects.toThrow(
      "The values file infra/environments/local/values/openbao-operator-login.yaml is missing from /repo",
    );
    expect(exists).toHaveBeenCalledWith(
      "/repo/infra/environments/common/values/openbao-memory-seal.yaml",
    );
  });
});
