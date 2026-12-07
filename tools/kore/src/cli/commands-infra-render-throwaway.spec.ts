import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { composePlatformDelivery, platformRender } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("node:fs/promises");
vi.mock("../platform/index.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();
const runner = sharedRunner;
const password = "throwaway-value-123";

function render() {
  return fakeContext({ command: "platform", action: "render" });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readFile).mockResolvedValue(`${password}\n`);
});

test("platform render --offline reads the throwaway admin password from stdin and gives it to the render", async () => {
  flags({ offline: true, "throwaway-admin-password-stdin": true });
  expect(await platformCommand(render())).toBe(0);
  expect(readFile).toHaveBeenCalledWith("/dev/stdin", "utf8");
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
    throwawayAdminPassword: password,
  });
});

test("platform render drops exactly one trailing newline from the password it reads on stdin", async () => {
  vi.mocked(readFile).mockResolvedValue(`${password}\n\n`);
  flags({ offline: true, "throwaway-admin-password-stdin": true });
  await platformCommand(render());
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
    throwawayAdminPassword: `${password}\n`,
  });
});

test("platform render refuses the password flag without --offline before it reads stdin or renders anything", async () => {
  flags({ "throwaway-admin-password-stdin": true });
  await expect(platformCommand(render())).rejects.toThrow(
    "--throwaway-admin-password-stdin needs --offline",
  );
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("platform render refuses the password flag with a lock before it composes the lock, reads stdin or renders", async () => {
  flags({
    "throwaway-admin-password-stdin": true,
    "platform-chart-lock": "c.json",
  });
  await expect(platformCommand(render())).rejects.toThrow(
    "--throwaway-admin-password-stdin needs --offline",
  );
  expect(composePlatformDelivery).not.toHaveBeenCalled();
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render refuses a password given as a value, since the flag takes its password on stdin", async () => {
  flags({ offline: true, "throwaway-admin-password-stdin": password });
  await expect(platformCommand(render())).rejects.toThrow(
    "--throwaway-admin-password-stdin takes no value",
  );
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render refuses an empty password from stdin before it renders anything", async () => {
  vi.mocked(readFile).mockResolvedValue("\n");
  flags({ offline: true, "throwaway-admin-password-stdin": true });
  await expect(platformCommand(render())).rejects.toThrow(
    "--throwaway-admin-password-stdin read an empty password",
  );
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render with no password flag reads no stdin and gives the render no password", async () => {
  flags({ offline: true });
  expect(await platformCommand(render())).toBe(0);
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
  });
});

test("platform render gives the password to the render of a locked platform too", async () => {
  const composed = fakeRepository({}, "/composed");
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
  flags({
    offline: true,
    "throwaway-admin-password-stdin": true,
    "platform-chart-lock": "c.json",
  });
  expect(await platformCommand(render())).toBe(0);
  expect(platformRender).toHaveBeenCalledWith(composed, runner, undefined, {
    offline: true,
    throwawayAdminPassword: password,
  });
});

test("platform render never prints the password it read from stdin", async () => {
  flags({ offline: true, "throwaway-admin-password-stdin": true });
  await platformCommand(render());
  expect(JSON.stringify(vi.mocked(print).mock.calls)).not.toContain(password);
});
