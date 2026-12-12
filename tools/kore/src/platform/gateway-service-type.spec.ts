import { beforeEach, describe, expect, test, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { fakeRepository } from "./platform-support.js";
import { gatewayDeclaresClusterIP } from "./gateway-service-type.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
const reply = (value: unknown) =>
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(value));

const first = "infra/environments/vps/values/platform-config.yaml";
const second = "infra/environments/vps/values/platform-config-extra.yaml";

const withValues = (files: string[] | undefined) =>
  fakeRepository(
    {
      name: "vps",
      provider: "managed",
      componentValues:
        files === undefined ? undefined : { "kore-platform-config": files },
    },
    "/repo",
  );

beforeEach(() => {
  vi.mocked(readFile).mockReset();
});

describe("the internal Gateway declares a ClusterIP Service", () => {
  test("a values file that sets gateway.service.type to ClusterIP declares it", async () => {
    reply({ gateway: { service: { type: "ClusterIP" } } });
    expect(await gatewayDeclaresClusterIP(withValues([first]))).toBe(true);
  });

  test("a values file that sets gateway.service.type to NodePort does not declare it", async () => {
    reply({ gateway: { service: { type: "NodePort" } } });
    expect(await gatewayDeclaresClusterIP(withValues([first]))).toBe(false);
  });

  test("a values file that sets no gateway.service.type does not declare it", async () => {
    reply({ gateway: { port: 443 } });
    expect(await gatewayDeclaresClusterIP(withValues([first]))).toBe(false);
  });

  test("ClusterIP in a second values file declares it, even when the first file sets another type", async () => {
    vi.mocked(readFile)
      .mockResolvedValueOnce(
        JSON.stringify({ gateway: { service: { type: "NodePort" } } }),
      )
      .mockResolvedValueOnce(
        JSON.stringify({ gateway: { service: { type: "ClusterIP" } } }),
      );
    expect(await gatewayDeclaresClusterIP(withValues([first, second]))).toBe(
      true,
    );
  });

  test("an environment with no kore-platform-config values declares nothing and reads no file", async () => {
    expect(await gatewayDeclaresClusterIP(withValues(undefined))).toBe(false);
    expect(readFile).not.toHaveBeenCalled();
  });

  test("a values file that does not exist does not declare it", async () => {
    vi.mocked(readFile).mockRejectedValue(
      Object.assign(new Error("gone"), { code: "ENOENT" }),
    );
    expect(await gatewayDeclaresClusterIP(withValues([first]))).toBe(false);
  });

  test("a values file that is not valid JSON does not declare it", async () => {
    vi.mocked(readFile).mockResolvedValue("{ nope");
    expect(await gatewayDeclaresClusterIP(withValues([first]))).toBe(false);
  });

  test("an unexpected read error is rethrown", async () => {
    vi.mocked(readFile).mockRejectedValue(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    await expect(gatewayDeclaresClusterIP(withValues([first]))).rejects.toThrow(
      "denied",
    );
  });
});
