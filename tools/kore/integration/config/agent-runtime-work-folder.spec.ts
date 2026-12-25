import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

const IMAGE = new URL("../../../../apps/agent-runtime/image/", import.meta.url);

async function read(name: string): Promise<string> {
  return readFile(new URL(name, IMAGE), "utf8");
}

test("the image copies claude_input.py beside the relay, and the relay imports it", async () => {
  const dockerfile = await read("Dockerfile");
  const copied = dockerfile.match(/^COPY (.+) \/usr\/local\/lib\/kore\/$/m)?.[1] ?? "";

  expect(copied.split(" ")).toContain("claude_input.py");
  expect(await read("relay.py")).toMatch(/^import claude_input$/m);
});

test("terminal main starts in the work folder, and each other terminal starts with no folder", async () => {
  const relay = await read("relay.py");

  expect(relay).toContain("if name == claude_input.TERMINAL:");
  expect(relay).toContain('where = ["--cwd", path]');
});

test("the work folder is ~/work, the folder that the relay makes before it starts terminal main", async () => {
  const claudeInput = await read("claude_input.py");

  expect(claudeInput).toContain('return os.path.realpath(os.path.expanduser("~/work"))');
});
