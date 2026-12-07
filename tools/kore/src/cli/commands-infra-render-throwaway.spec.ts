import { beforeEach, expect, test, vi } from "vitest";
import { composePlatformDelivery, platformRender } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import {
  fakeContext,
  fakeRepository,
  parsedArgs,
  sharedRunner,
} from "./cli-support.js";
import { throwawayAdminPasswordOption } from "./flags.js";
import { print } from "./output.js";

vi.mock("../platform/index.js");
vi.mock("./output.js");
vi.mock("./flags.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flags.js")>()),
  throwawayAdminPasswordOption: vi.fn(),
}));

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
  vi.mocked(throwawayAdminPasswordOption).mockResolvedValue({});
});

test("platform render gives the render the throwaway admin password the reader returns", async () => {
  vi.mocked(throwawayAdminPasswordOption).mockResolvedValue({
    throwawayAdminPassword: password,
  });
  expect(await platformCommand(render({ offline: true }))).toBe(0);
  expect(throwawayAdminPasswordOption).toHaveBeenCalledWith(
    expect.objectContaining({ flags: expect.any(Map) }),
  );
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
    throwawayAdminPassword: password,
  });
});

test("platform render with no password from the reader gives the render exactly the options it had before", async () => {
  expect(await platformCommand(render({ offline: true }))).toBe(0);
  expect(platformRender).toHaveBeenCalledWith(repository, runner, undefined, {
    offline: true,
  });
});

test("platform render stops and renders nothing when the reader refuses the password flag", async () => {
  vi.mocked(throwawayAdminPasswordOption).mockRejectedValue(
    new Error("--throwaway-admin-password-stdin needs --offline"),
  );
  await expect(
    platformCommand(render({ "throwaway-admin-password-stdin": true })),
  ).rejects.toThrow("--throwaway-admin-password-stdin needs --offline");
  expect(platformRender).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("platform render reads the password before it composes a locked platform", async () => {
  const composed = fakeRepository({}, "/composed");
  vi.mocked(composePlatformDelivery).mockResolvedValue(composed);
  vi.mocked(throwawayAdminPasswordOption).mockResolvedValue({
    throwawayAdminPassword: password,
  });
  expect(
    await platformCommand(
      render({ offline: true, "platform-chart-lock": "c.json" }),
    ),
  ).toBe(0);
  expect(
    vi.mocked(throwawayAdminPasswordOption).mock.invocationCallOrder[0],
  ).toBeLessThan(
    vi.mocked(composePlatformDelivery).mock.invocationCallOrder[0]!,
  );
  expect(platformRender).toHaveBeenCalledWith(composed, runner, undefined, {
    offline: true,
    throwawayAdminPassword: password,
  });
});

test("platform render refuses a locked render before it composes the lock when the reader refuses", async () => {
  vi.mocked(throwawayAdminPasswordOption).mockRejectedValue(
    new Error("--throwaway-admin-password-stdin needs --offline"),
  );
  await expect(
    platformCommand(
      render({
        "throwaway-admin-password-stdin": true,
        "platform-chart-lock": "c.json",
      }),
    ),
  ).rejects.toThrow("--throwaway-admin-password-stdin needs --offline");
  expect(composePlatformDelivery).not.toHaveBeenCalled();
  expect(platformRender).not.toHaveBeenCalled();
});

test("platform render never prints the password the reader returned", async () => {
  vi.mocked(throwawayAdminPasswordOption).mockResolvedValue({
    throwawayAdminPassword: password,
  });
  await platformCommand(render({ offline: true }));
  expect(JSON.stringify(vi.mocked(print).mock.calls)).not.toContain(password);
});
