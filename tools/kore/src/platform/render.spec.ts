import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import {
  absolute,
  featureEnabled,
  orderedComponents,
  renderSkipsFlagOffFlag,
} from "../config/index.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  manifestSource,
  withAbsoluteChart,
} from "./helm.js";
import { redactManifest } from "./render-redaction.js";
import { platformRender, withRenderSkipsFlagOff } from "./render.js";
import { composeSuborgDelivery } from "./suborg-delivery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises", () => ({ mkdir: vi.fn(), writeFile: vi.fn() }));
vi.mock("../config/index.js", () => ({
  absolute: vi.fn(),
  featureEnabled: vi.fn(() => true),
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
vi.mock("./render-redaction.js", () => ({ redactManifest: vi.fn() }));
vi.mock("./suborg-delivery.js", () => ({ composeSuborgDelivery: vi.fn() }));

const repository = fakeRepository({}, "/repo");
const chart = fakeComponent({ name: "reference" });
const manifest = fakeComponent({ name: "crds", kind: "manifest" });

beforeEach(() => {
  vi.mocked(helmTemplateArgs).mockImplementation((_repo, component) => [
    "template",
    component.name,
  ]);
  vi.mocked(withAbsoluteChart).mockImplementation((_repo, _component, args) => [
    ...args,
  ]);
  vi.mocked(helmEnv).mockReturnValue(undefined);
  vi.mocked(envOption).mockReturnValue({});
  vi.mocked(manifestSource).mockReturnValue("/repo/manifests/crds");
  vi.mocked(absolute).mockImplementation((_repo, path) => `/abs/${path}`);
  vi.mocked(composeSuborgDelivery).mockImplementation(async (repo) => repo);
});

test("the render composes the Kore URL before it renders, so a read-only render gives each chart the URL up gives it", async () => {
  const composed = {
    ...repository,
    suborgDelivery: { repoURL: "https://github.com/corekraft/kore.git" },
  };
  vi.mocked(composeSuborgDelivery).mockResolvedValue(composed);
  vi.mocked(orderedComponents).mockReturnValue([chart]);
  const { runner } = fakeRunner(() => "");

  await platformRender(repository, runner);

  expect(composeSuborgDelivery).toHaveBeenCalledWith(repository, runner);
  expect(helmTemplateArgs).toHaveBeenCalledWith(composed, chart, false);
});

test("a chart is written to the output directory only after it is redacted, with owner-only permissions", async () => {
  vi.mocked(orderedComponents).mockReturnValue([chart]);
  vi.mocked(redactManifest).mockReturnValue("redacted-yaml");
  const { runner, run } = fakeRunner((command) =>
    command === "helm" ? "raw-secret-value" : "",
  );

  await platformRender(repository, runner, "rendered");

  expect(redactManifest).toHaveBeenCalledWith("raw-secret-value");
  expect(mkdir).toHaveBeenCalledWith("/abs/rendered", { recursive: true });
  expect(writeFile).toHaveBeenCalledWith(
    join("/abs/rendered", "reference.yaml"),
    "redacted-yaml",
    { mode: 0o600 },
  );
  expect(run).toHaveBeenLastCalledWith(
    "kubectl",
    ["apply", "--dry-run=client", "--validate=false", "--filename", "-"],
    { capture: true, input: "raw-secret-value" },
  );
});

test("without an output directory a chart is validated and nothing is created or written", async () => {
  vi.mocked(orderedComponents).mockReturnValue([chart]);
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner);

  expect(absolute).not.toHaveBeenCalled();
  expect(mkdir).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
  expect(redactManifest).not.toHaveBeenCalled();
  expect(run.mock.calls.map(([command]) => command)).toEqual([
    "helm",
    "kubectl",
  ]);
});

test("a manifest component is validated with a recursive client dry-run and never rendered through Helm", async () => {
  vi.mocked(orderedComponents).mockReturnValue([manifest]);
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner);

  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      "apply",
      "--dry-run=client",
      "--validate=false",
      "--recursive",
      "--filename",
      "/repo/manifests/crds",
    ],
    { capture: true, cwd: "/repo" },
  );
});

test("every cluster call the render makes is a client dry-run, never an apply", async () => {
  vi.mocked(orderedComponents).mockReturnValue([chart, manifest]);
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner);

  const kubectl = run.mock.calls.filter(([command]) => command === "kubectl");
  expect(kubectl).toHaveLength(2);
  for (const [, args] of kubectl) {
    expect(args).toContain("--dry-run=client");
    expect(args[0]).toBe("apply");
  }
});

test("components are rendered in the order the catalog gives them", async () => {
  const second = fakeComponent({ name: "cnpg" });
  vi.mocked(orderedComponents).mockReturnValue([chart, second]);
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner);

  const helmCalls = run.mock.calls.filter(([command]) => command === "helm");
  expect(helmCalls.map(([, args]) => args)).toEqual([
    ["template", "reference"],
    ["template", "cnpg"],
  ]);
});

test("an offline render calls no kubectl, helm install, k3d or tofu through the runner, only helm template", async () => {
  vi.mocked(orderedComponents).mockReturnValue([chart, manifest]);
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner, undefined, { offline: true });

  expect(run.mock.calls.map(([command, args]) => [command, args])).toEqual([
    ["helm", ["template", "reference"]],
  ]);
});

test("an offline render templates each chart with the arguments the default render gives it", async () => {
  vi.mocked(orderedComponents).mockReturnValue([chart]);
  const online = fakeRunner();
  const offline = fakeRunner();

  await platformRender(repository, online.runner);
  await platformRender(repository, offline.runner, undefined, {
    offline: true,
  });

  const helmCalls = (run: typeof online.run) =>
    run.mock.calls.filter(([command]) => command === "helm");
  expect(helmCalls(offline.run)).toHaveLength(1);
  expect(helmCalls(offline.run)).toEqual(helmCalls(online.run));
});

test("an offline render writes each redacted chart to the output directory with owner-only permissions", async () => {
  vi.mocked(orderedComponents).mockReturnValue([chart]);
  vi.mocked(redactManifest).mockReturnValue("redacted-yaml");
  const { runner } = fakeRunner((command) =>
    command === "helm" ? "raw-secret-value" : "",
  );

  await platformRender(repository, runner, "rendered", { offline: true });

  expect(redactManifest).toHaveBeenCalledWith("raw-secret-value");
  expect(writeFile).toHaveBeenCalledWith(
    join("/abs/rendered", "reference.yaml"),
    "redacted-yaml",
    { mode: 0o600 },
  );
});

test("an offline render skips a manifest component, which only a kubectl dry-run would validate", async () => {
  vi.mocked(orderedComponents).mockReturnValue([manifest]);
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner, undefined, { offline: true });

  expect(run).not.toHaveBeenCalled();
});

function featureOn(...on: string[]) {
  return (_environment: unknown, flag: string) => on.includes(flag);
}

test("with render-skips-flag-off on, a component whose feature flag is off is neither templated, validated nor written", async () => {
  const gated = fakeComponent({ name: "openbao", featureFlag: "openbao" });
  vi.mocked(orderedComponents).mockReturnValue([gated]);
  vi.mocked(featureEnabled).mockImplementation(
    featureOn(renderSkipsFlagOffFlag),
  );
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner, "rendered");

  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("with render-skips-flag-off off, a component whose feature flag is off is still rendered, as on main", async () => {
  const gated = fakeComponent({ name: "openbao", featureFlag: "openbao" });
  vi.mocked(orderedComponents).mockReturnValue([gated]);
  vi.mocked(featureEnabled).mockImplementation(featureOn());
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner);

  expect(run.mock.calls.map(([command]) => command)).toEqual([
    "helm",
    "kubectl",
  ]);
});

test("with render-skips-flag-off on, a component whose feature flag is on is still rendered", async () => {
  const flagged = fakeComponent({ name: "openbao", featureFlag: "openbao" });
  vi.mocked(orderedComponents).mockReturnValue([flagged]);
  vi.mocked(featureEnabled).mockImplementation(
    featureOn(renderSkipsFlagOffFlag, "openbao"),
  );
  const { runner, run } = fakeRunner();

  await platformRender(repository, runner);

  expect(run.mock.calls.map(([command]) => command)).toEqual([
    "helm",
    "kubectl",
  ]);
});

test("withRenderSkipsFlagOff returns a copy with render-skips-flag-off on and leaves the repository unchanged", () => {
  const copy = withRenderSkipsFlagOff(repository);

  expect(copy).not.toBe(repository);
  expect(copy.environment.features?.[renderSkipsFlagOffFlag]).toBe(true);
  expect(repository.environment.features?.[renderSkipsFlagOffFlag]).toBe(
    undefined,
  );
});

test("an offline render still composes the Kore URL before it renders", async () => {
  const composed = {
    ...repository,
    suborgDelivery: { repoURL: "https://github.com/corekraft/kore.git" },
  };
  vi.mocked(composeSuborgDelivery).mockResolvedValue(composed);
  vi.mocked(orderedComponents).mockReturnValue([chart]);
  const { runner } = fakeRunner(() => "");

  await platformRender(repository, runner, undefined, { offline: true });

  expect(composeSuborgDelivery).toHaveBeenCalledWith(repository, runner);
  expect(helmTemplateArgs).toHaveBeenCalledWith(composed, chart, false);
});
