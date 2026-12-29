import { mkdir, writeFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { absolute, orderedComponents } from "../config/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  manifestSource,
  withAbsoluteChart,
} from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";
import { redactManifest } from "./render-redaction.js";
import { platformRender } from "./render.js";
import { composeSuborgDelivery } from "./suborg-delivery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises", () => ({ mkdir: vi.fn(), writeFile: vi.fn() }));
vi.mock("../config/index.js", () => ({
  absolute: vi.fn(),
  componentGatedOff: vi.fn(() => false),
  featureEnabled: vi.fn(() => false),
  orderedComponents: vi.fn(),
  renderSkipsFlagOffFlag: "render-skips-flag-off",
}));
vi.mock("./helm.js", () => ({
  envOption: vi.fn(),
  helmEnv: vi.fn(),
  helmTemplateArgs: vi.fn(),
  manifestSource: vi.fn(),
  withAbsoluteChart: vi.fn(),
}));
vi.mock("./helm-values-input.js", () => ({ helmValuesInput: vi.fn() }));
vi.mock("./render-redaction.js", () => ({ redactManifest: vi.fn() }));
vi.mock("./suborg-delivery.js", () => ({ composeSuborgDelivery: vi.fn() }));

const password = "throwaway-value-123";
const encoded = Buffer.from(password).toString("base64");
const repository = fakeRepository({}, "/repo");
const grafana = fakeComponent({ name: "grafana" });
const reference = fakeComponent({ name: "reference" });
const secret = [
  "apiVersion: v1",
  "kind: Secret",
  "metadata:",
  "  name: grafana",
  "data:",
  `  admin-password: ${encoded}`,
  "  checksum: abc123",
  "",
].join("\n");
const options = { offline: true, throwawayAdminPassword: password };

beforeEach(() => {
  vi.mocked(helmTemplateArgs).mockImplementation((_repo, component, stdin) => [
    "template",
    component.name,
    ...(stdin ? ["--values", "-"] : []),
  ]);
  vi.mocked(helmValuesInput).mockImplementation(
    (_repo, _component, extra) => extra,
  );
  vi.mocked(withAbsoluteChart).mockImplementation((_repo, _component, args) => [
    ...args,
  ]);
  vi.mocked(helmEnv).mockReturnValue(undefined);
  vi.mocked(envOption).mockReturnValue({});
  vi.mocked(manifestSource).mockReturnValue("/repo/manifests/crds");
  vi.mocked(absolute).mockImplementation((_repo, path) => `/abs/${path}`);
  vi.mocked(composeSuborgDelivery).mockImplementation(async (repo) => repo);
  vi.mocked(orderedComponents).mockReturnValue([grafana, reference]);
});

function helmInputs(run: ReturnType<typeof fakeRunner>["run"]) {
  return run.mock.calls
    .filter(([command]) => command === "helm")
    .map(([, , runOptions]) => runOptions?.input);
}

test("an offline throwaway render gives helm stdin values that name the grafana Secret for the admin password, for the Grafana chart only", async () => {
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner, undefined, options);

  expect(helmInputs(run)).toEqual([
    "admin:\n  existingSecret: grafana\n  userKey: admin-user\n  passwordKey: admin-password\n",
    undefined,
  ]);
});

test("an offline throwaway render sets no plain adminPassword, and the throwaway password reaches no helm input", async () => {
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner, undefined, options);

  const inputs = JSON.stringify(helmInputs(run));
  expect(inputs).not.toContain("adminPassword");
  expect(inputs).not.toContain(password);
});

test("the password is never in helm's arguments, and Grafana's stdin values are its first values file", async () => {
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner, undefined, options);

  const helmArgs = run.mock.calls
    .filter(([command]) => command === "helm")
    .map(([, args]) => args);
  expect(JSON.stringify(helmArgs)).not.toContain(password);
  expect(helmTemplateArgs).toHaveBeenCalledWith(repository, grafana, true, {});
  expect(helmTemplateArgs).toHaveBeenCalledWith(
    repository,
    reference,
    false,
    {},
  );
});

test("the chart written to disk is redaction's output for helm's output, so the password reaches disk only redacted", async () => {
  vi.mocked(redactManifest).mockReturnValue("redacted-yaml");
  const { runner } = fakeRunner((command) =>
    command === "helm" ? secret : "",
  );

  await platformRender(repository, runner, "rendered", options);

  expect(redactManifest).toHaveBeenCalledWith(secret);
  expect(vi.mocked(writeFile).mock.calls[0]?.[1]).toBe("redacted-yaml");
});

test("two offline renders with the same password give helm the same input and write the same files", async () => {
  vi.mocked(redactManifest).mockImplementation((manifest) => manifest);
  const render = async () => {
    const { runner, run } = fakeRunner((command) =>
      command === "helm" ? secret : "",
    );
    await platformRender(repository, runner, "rendered", options);
    return {
      inputs: helmInputs(run),
      files: vi.mocked(writeFile).mock.calls.map(([, content]) => content),
    };
  };

  const first = await render();
  vi.mocked(writeFile).mockClear();

  expect(await render()).toEqual(first);
});

test("an offline render with no throwaway password gives helm no stdin, so no chart's values change", async () => {
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner, undefined, { offline: true });

  expect(helmInputs(run)).toEqual([undefined, undefined]);
  expect(helmTemplateArgs).toHaveBeenCalledWith(repository, grafana, false, {});
});

test("a throwaway password without offline is refused before any command runs or the output directory is created", async () => {
  const { runner, run } = fakeRunner();

  await expect(
    platformRender(repository, runner, "rendered", {
      throwawayAdminPassword: password,
    }),
  ).rejects.toThrow(/offline/);

  expect(run).not.toHaveBeenCalled();
  expect(mkdir).not.toHaveBeenCalled();
});

test("an empty throwaway password is refused before any command runs", async () => {
  const { runner, run } = fakeRunner();

  await expect(
    platformRender(repository, runner, undefined, {
      offline: true,
      throwawayAdminPassword: "",
    }),
  ).rejects.toThrow(/empty/);

  expect(run).not.toHaveBeenCalled();
});
