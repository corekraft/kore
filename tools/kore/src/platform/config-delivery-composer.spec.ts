import { beforeEach, expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  composeConfigDeliveryFeatures,
  writeComposedFile,
} from "./config-delivery-composer.js";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
}));

const root = "/repo";
const commit = "9f3c2ab";
const overlay = "infra/environments/nonprod/environment.yaml";
const GIT = "git";

function runnerShowing(
  text: string,
): Runner & { run: ReturnType<typeof vi.fn> } {
  const run = vi.fn(async () => ({ stdout: text, stderr: "", exitCode: 0 }));
  return { run } as unknown as Runner & { run: ReturnType<typeof vi.fn> };
}

function overlayWith(features: Record<string, boolean>): string {
  return JSON.stringify({ production: false, features });
}

function environmentNamed(
  name: string,
  composerFlag = true,
  renderFlagOff = true,
): { name: string; features: Record<string, boolean> } {
  return {
    name,
    features: {
      "config-delivery-composer": composerFlag,
      "render-skips-flag-off": renderFlagOff,
    },
  };
}

const nonprod = environmentNamed("nonprod");

beforeEach(() => {
  vi.clearAllMocks();
});

test("composes nothing and runs no git while config-delivery-composer is off in the environment", async () => {
  const runner = runnerShowing(overlayWith({}));
  const composed = await composeConfigDeliveryFeatures(
    { root, environment: environmentNamed("nonprod", false), commit },
    runner,
  );
  expect(composed).toBeUndefined();
  expect(runner.run).not.toHaveBeenCalled();
});

test("composes nothing when the environment does not list config-delivery-composer at all", async () => {
  const runner = runnerShowing(overlayWith({}));
  const composed = await composeConfigDeliveryFeatures(
    { root, environment: { name: "nonprod", features: {} }, commit },
    runner,
  );
  expect(composed).toBeUndefined();
  expect(runner.run).not.toHaveBeenCalled();
});

test("reads the overlay at the named commit through git, not from the working tree", async () => {
  const runner = runnerShowing(overlayWith({}));
  await composeConfigDeliveryFeatures(
    { root, environment: nonprod, commit },
    runner,
  );
  expect(vi.mocked(runner.run).mock.calls[0]).toEqual([
    "git",
    ["-C", root, "show", `${commit}:${overlay}`],
  ]);
});

test("composes the overlay features into kore-config-delivery/features.json, sorted by name", async () => {
  const runner = runnerShowing(
    overlayWith({ "external-dns": false, "config-delivery-composer": true }),
  );
  const composed = await composeConfigDeliveryFeatures(
    { root, environment: nonprod, commit },
    runner,
  );
  expect(composed).toEqual({
    relativePath: "kore-config-delivery/features.json",
    text: '{\n  "features": {\n    "config-delivery-composer": true,\n    "external-dns": false\n  }\n}\n',
  });
});

test("a changed feature value at the commit changes the composed text", async () => {
  const before = await composeConfigDeliveryFeatures(
    { root, environment: nonprod, commit },
    runnerShowing(overlayWith({ "external-dns": false })),
  );
  const after = await composeConfigDeliveryFeatures(
    { root, environment: nonprod, commit },
    runnerShowing(overlayWith({ "external-dns": true })),
  );
  expect(after?.text).not.toEqual(before?.text);
  expect(after?.text).toContain('"external-dns": true');
});

test("an overlay that lists its features in another order composes the same bytes", async () => {
  const first = await composeConfigDeliveryFeatures(
    { root, environment: nonprod, commit },
    runnerShowing(overlayWith({ a: true, b: false })),
  );
  const second = await composeConfigDeliveryFeatures(
    { root, environment: nonprod, commit },
    runnerShowing(overlayWith({ b: false, a: true })),
  );
  expect(second?.text).toEqual(first?.text);
});

test("refuses an overlay at the commit that is not JSON-compatible, naming the file and the commit", async () => {
  const runner = runnerShowing("features:\n  a: true\n");
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit },
      runner,
    ),
  ).rejects.toThrow(
    `${overlay} at ${commit} is not JSON-compatible; write it in JSON syntax and commit it, then rerun`,
  );
});

function gitFailure(stderr: string): CommandError {
  return new CommandError(GIT, ["-C", root, "show"], {
    stdout: "",
    stderr,
    code: 128,
  });
}

function runnerFailing(error: unknown): Runner {
  return {
    run: vi.fn(async () => {
      throw error;
    }),
  } as unknown as Runner;
}

test("refuses a commit that git cannot find, and puts git's stderr in the message", async () => {
  const runner = runnerFailing(
    gitFailure("fatal: invalid object name 'abc1234'.\n"),
  );
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit },
      runner,
    ),
  ).rejects.toThrow(
    `cannot read ${overlay} at commit ${commit} (git: fatal: invalid object name 'abc1234'.); fetch the commit into this checkout, then rerun`,
  );
});

test("refuses a path that git cannot find at the commit, and puts git's stderr in the message", async () => {
  const runner = runnerFailing(
    gitFailure(`fatal: path '${overlay}' does not exist in '${commit}'\n`),
  );
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit },
      runner,
    ),
  ).rejects.toThrow(
    `cannot read ${overlay} at commit ${commit} (git: fatal: path '${overlay}' does not exist in '${commit}'); fetch the commit into this checkout, then rerun`,
  );
});

test("passes on a git failure that is neither an unknown commit nor a missing path", async () => {
  const failure = gitFailure(
    "fatal: cannot change to '/repo': No such file or directory\n",
  );
  const runner = runnerFailing(failure);
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit },
      runner,
    ),
  ).rejects.toBe(failure);
});

test("passes on a failure to start git, such as a missing git binary", async () => {
  const failure = Object.assign(new Error("spawn git ENOENT"), {
    code: "ENOENT",
  });
  const runner = runnerFailing(failure);
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit },
      runner,
    ),
  ).rejects.toBe(failure);
});

test("refuses an overlay with no features map, naming the file and the commit", async () => {
  const runner = runnerShowing(JSON.stringify({ production: false }));
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit },
      runner,
    ),
  ).rejects.toThrow(
    `${overlay} at ${commit} must be a JSON object whose "features" is an object of boolean values; fix it, commit it, then rerun`,
  );
});

test.each([
  ["a features list", '{"features": ["external-dns"]}'],
  ["a features null", '{"features": null}'],
  ["a features string", '{"features": "external-dns"}'],
  ["a feature with a text value", '{"features": {"external-dns": "on"}}'],
])(
  "refuses an overlay with %s instead of composing from it",
  async (_label, text) => {
    const runner = runnerShowing(text);
    await expect(
      composeConfigDeliveryFeatures(
        { root, environment: nonprod, commit },
        runner,
      ),
    ).rejects.toThrow(
      `${overlay} at ${commit} must be a JSON object whose "features" is an object of boolean values`,
    );
  },
);

test.each([
  ["null", "null"],
  ["an array", "[]"],
])(
  "refuses an overlay that parses to %s, so an unreadable proof is never read as no features",
  async (_label, text) => {
    const runner = runnerShowing(text);
    await expect(
      composeConfigDeliveryFeatures(
        { root, environment: nonprod, commit },
        runner,
      ),
    ).rejects.toThrow(
      `${overlay} at ${commit} must be a JSON object whose "features" is an object of boolean values`,
    );
  },
);

test("refuses a commit that starts with a dash before git runs", async () => {
  const runner = runnerShowing(overlayWith({}));
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit: "--output=/tmp/x" },
      runner,
    ),
  ).rejects.toThrow(
    `commit "--output=/tmp/x" is not a hex object name; pass 7 to 40 lowercase hex digits, the name of a commit, then rerun`,
  );
  expect(runner.run).not.toHaveBeenCalled();
});

test("refuses a commit name that is not hex, before git runs", async () => {
  const runner = runnerShowing(overlayWith({}));
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: nonprod, commit: "main" },
      runner,
    ),
  ).rejects.toThrow(`commit "main" is not a hex object name`);
  expect(runner.run).not.toHaveBeenCalled();
});

test("refuses an environment outside the catalog before git runs, naming the catalog", async () => {
  const runner = runnerShowing(overlayWith({}));
  await expect(
    composeConfigDeliveryFeatures(
      { root, environment: environmentNamed("../../etc"), commit },
      runner,
    ),
  ).rejects.toThrow(
    `environment "../../etc" is not in the catalog; use one of local, managed-example, nonprod, prod, vps`,
  );
  expect(runner.run).not.toHaveBeenCalled();
});

test("writes the composed file under the output directory, creating its folder first", async () => {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const target = await writeComposedFile("/out", {
    relativePath: "kore-config-delivery/features.json",
    text: "{}\n",
  });
  expect(target).toEqual("/out/kore-config-delivery/features.json");
  expect(mkdir).toHaveBeenCalledWith("/out/kore-config-delivery", {
    recursive: true,
  });
  expect(writeFile).toHaveBeenCalledWith(
    "/out/kore-config-delivery/features.json",
    "{}\n",
  );
});
