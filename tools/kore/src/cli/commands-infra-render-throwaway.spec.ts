import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { composePlatformDelivery, platformRender } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import {
  fakeContext,
  fakeRepository,
  parsedArgs,
  sharedRunner,
} from "./cli-support.js";
import { print } from "./output.js";

vi.mock("node:fs/promises");
vi.mock("../platform/index.js");
vi.mock("./output.js");

const repository = fakeRepository();
const runner = sharedRunner;
const password = "throwaway-value-123";

function render(values: Record<string, string | boolean> = {}) {
  return fakeContext({
    command: "platform",
    action: "render",
    parsed: parsedArgs(values),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readFile).mockResolvedValue(`${password}\n`);
});

test("platform render --offline reads the throwaway admin password from stdin and gives it to the render", async () => {
  expect(
    await platformCommand(
      render({ offline: true, "throwaway-admin-password-stdin": true }),
    ),
  ).toBe(0);
  expect(readFile).toHaveBeenCalledWith("/dev/stdin", "utf8");
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
    throwawayAdminPassword: password,
  });
});

test("platform render drops exactly one trailing newline from the password it reads on stdin", async () => {
  vi.mocked(readFile).mockResolvedValue(`${password}\n\n`);
  await platformCommand(
    render({ offline: true, "throwaway-admin-password-stdin": true }),
  );
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
    throwawayAdminPassword: `${password}\n`,
  });
});

test("platform render refuses the password flag without --offline before it reads stdin or renders anything", async () => {
  await expect(
    platformCommand(render({ "throwaway-admin-password-stdin": true })),
  ).rejects.toThrow("--throwaway-admin-password-stdin needs --offline");
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("platform render refuses the password flag with a lock before it composes the lock, reads stdin or renders", async () => {
  await expect(
    platformCommand(
      render({
        "throwaway-admin-password-stdin": true,
        "platform-chart-lock": "c.json",
      }),
    ),
  ).rejects.toThrow("--throwaway-admin-password-stdin needs --offline");
  expect(composePlatformDelivery).not.toHaveBeenCalled();
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render refuses a password given as a value, since the flag takes its password on stdin", async () => {
  await expect(
    platformCommand(
      render({ offline: true, "throwaway-admin-password-stdin": password }),
    ),
  ).rejects.toThrow("--throwaway-admin-password-stdin takes no value");
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render refuses an empty password from stdin before it renders anything", async () => {
  vi.mocked(readFile).mockResolvedValue("\n");
  await expect(
    platformCommand(
      render({ offline: true, "throwaway-admin-password-stdin": true }),
    ),
  ).rejects.toThrow("--throwaway-admin-password-stdin read an empty password");
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render with no password flag reads no stdin and gives the render no password", async () => {
  expect(await platformCommand(render({ offline: true }))).toBe(0);
  expect(readFile).not.toHaveBeenCalled();
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
  });
});

test("platform render gives the password to the render of a locked platform too", async () => {
  const composed = fakeRepository({}, "/composed");
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
  expect(
    await platformCommand(
      render({
        offline: true,
        "throwaway-admin-password-stdin": true,
        "platform-chart-lock": "c.json",
      }),
    ),
  ).toBe(0);
  expect(platformRender).toHaveBeenCalledWith(composed, runner, undefined, {
    offline: true,
    throwawayAdminPassword: password,
  });
});

test("platform render never prints the password it read from stdin", async () => {
  await platformCommand(
    render({ offline: true, "throwaway-admin-password-stdin": true }),
  );
  expect(JSON.stringify(vi.mocked(print).mock.calls)).not.toContain(password);
});
