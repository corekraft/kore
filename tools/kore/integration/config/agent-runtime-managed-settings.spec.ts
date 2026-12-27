import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const IMAGE = "apps/agent-runtime/image";
const SETTINGS = "/etc/claude-code/managed-settings.json";
const FOLDER = "install -d -o root -g root -m 0755 /etc/claude-code;";
const COPY = `COPY --chown=0:0 --chmod=0644 managed-settings.json ${SETTINGS}`;

async function read(name: string): Promise<string> {
  return readFile(join(await findRoot(), IMAGE, name), "utf8");
}

test("the image creates the folder of the managed settings, which only root can change", async () => {
  assert.ok(
    (await read("Dockerfile")).includes(FOLDER),
    `${IMAGE}/Dockerfile must create the folder with: ${FOLDER}`,
  );
});

test("the image copies the managed settings to their path as root, read-only for the other users, after the folder exists", async () => {
  const dockerfile = await read("Dockerfile");
  assert.ok(
    dockerfile.includes(COPY),
    `${IMAGE}/Dockerfile must copy the settings with: ${COPY}`,
  );
  assert.ok(
    dockerfile.indexOf(FOLDER) < dockerfile.indexOf(COPY),
    `${IMAGE}/Dockerfile must create the folder before it copies the settings into it`,
  );
});

test("Claude Code starts in a mode that asks before a change", async () => {
  const settings = JSON.parse(await read("managed-settings.json"));
  assert.deepEqual(
    settings,
    {
      allowManagedHooksOnly: true,
      allowManagedMcpServersOnly: true,
      allowManagedPermissionRulesOnly: true,
      allowedMcpServers: [],
      disableClaudeAiConnectors: true,
      forceLoginMethod: "claudeai",
      model: "sonnet",
      enableArtifact: false,
      env: {
        ANTHROPIC_BASE_URL: "https://api.anthropic.com",
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
        DISABLE_TELEMETRY: "1",
      },
      permissions: {
        defaultMode: "default",
        disableAutoMode: "disable",
        disableBypassPermissionsMode: "disable",
        deny: ["Read(~/.claude/**)"],
      },
      strictKnownMarketplaces: [],
    },
    `${IMAGE}/managed-settings.json must hold exactly the settings of the whole object, and no other key`,
  );
});
