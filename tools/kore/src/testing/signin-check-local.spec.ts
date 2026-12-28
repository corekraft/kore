import { describe, expect, it, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { runHeadlessBrowser } from "./headless-browser.js";
import { checkSignIn } from "./signin-check.js";

vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  backstageHostname: vi.fn(() => "backstage.kore.internal"),
  keycloakHostname: vi.fn(() => "keycloak.platform.kore.internal"),
}));
vi.mock("./headless-browser.js", () => ({
  pinnedBrowserImage: "mcr.microsoft.com/playwright:pinned",
  runHeadlessBrowser: vi.fn(),
}));

describe("checkSignIn on the local profile only", () => {
  it("the Keycloak test users run on the local profile only: refuses a managed provider before any runner call", async () => {
    const managed = {
      environment: { provider: "managed" },
    } as unknown as Repository;
    const run = vi.fn();
    await expect(
      checkSignIn(managed, { run } as unknown as Runner),
    ).rejects.toThrow("runs on the local profile only");
    expect(run).not.toHaveBeenCalled();
    expect(runHeadlessBrowser).not.toHaveBeenCalled();
  });
});
