import { expect, test } from "vitest";
import { findRoot } from "./index.js";
import { loadSandboxEgressHosts } from "./sandbox-egress-load.js";

test("the sandbox host list holds its four hosts and no host of GitHub, so an agent sandbox reaches neither api.github.com nor codeload.github.com", async () => {
  const hosts = await loadSandboxEgressHosts(await findRoot(), {
    features: { "agent-runtime-service": true },
  });
  expect(hosts).toEqual([
    "api.anthropic.com",
    "claude.ai",
    "platform.claude.com",
    "downloads.claude.ai",
  ]);
});
