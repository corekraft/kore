import { describe, expect, it } from "vitest";
import {
  appDeclaredGatesOf,
  appDeclaredSourcesOf,
} from "./app-declared-read.js";
import type { ChangedFile } from "./diff.js";
import type { Api } from "./manifest-source.js";
import { add, file } from "./tooling.fixtures.js";

const REPO = "corekraft/kore";
const HEAD = "head-sha";
const FLAG = "grants.worker-identity.enabled";
const SOURCE =
  "apps/grants/src/main/kotlin/dev/kore/grants/worker/WorkerIdentityConfig.kt";
const TEST =
  "apps/grants/src/test/kotlin/dev/kore/grants/worker/WorkerIdentityTest.kt";
const MODULE_SOURCE =
  "apps/grants/worker/src/main/kotlin/dev/kore/grants/worker/WorkerExtra.kt";
const OTHER_FLAGS = "apps/other/flags.yaml";

const GRANTS_FLAGS = JSON.stringify({
  flags: [{ name: FLAG, default: false }],
});

const RESOURCES = "apps/grants/src/main/resources";
const MODULE_RESOURCES = "apps/grants/worker/src/main/resources";
const CONFIG_TEXT = "grants.worker-identity.enabled: false\n";

const repoFiles: Record<string, string> = {
  "apps/grants/flags.yaml": GRANTS_FLAGS,
  [SOURCE]: "source text",
  [TEST]: "test text",
  [`${RESOURCES}/application.yaml`]: CONFIG_TEXT,
  [`${RESOURCES}/notes.txt`]: "grants.worker-identity.enabled: true",
  [`${MODULE_RESOURCES}/application.yml`]: CONFIG_TEXT,
  [`${MODULE_RESOURCES}/application-local.properties`]:
    "grants.worker-identity.enabled=false\n",
  [OTHER_FLAGS]: JSON.stringify({
    flags: [{ name: "other.flag", default: false }],
  }),
};

const listing = (dir: string): string =>
  Object.keys(repoFiles)
    .filter(
      (p) => p.startsWith(`${dir}/`) && !p.slice(dir.length + 1).includes("/"),
    )
    .join("\n");

const api: Api = async (args) => {
  const target = args[args.length - 1] ?? "";
  const path = target
    .replace(`repos/${REPO}/contents/`, "")
    .replace(`?ref=${HEAD}`, "");
  if (args.includes("--jq")) {
    return listing(path);
  }
  const text = target.endsWith(`?ref=${HEAD}`) ? repoFiles[path] : undefined;
  if (text === undefined) {
    throw new Error(`gh api ${target} failed: HTTP 404 Not Found`);
  }
  return text;
};

const changed = [
  file(SOURCE, [[add("class WorkerIdentityConfig {")]]),
  file(TEST, [[add("class WorkerIdentityTest {")]]),
];

const sourcesOf = async (reader: Api, files: readonly ChangedFile[]) => {
  const read = await appDeclaredSourcesOf(reader, REPO, HEAD, files);
  if (read === undefined) {
    throw new Error("the changed files hold an app source, so none was read");
  }
  return read;
};

describe("appDeclaredSourcesOf reads each changed app's flags file and source at the head commit", () => {
  it("reads the declared flags of an app that a changed source names, and no other app", async () => {
    const read = await sourcesOf(api, changed);
    expect([...read.declared]).toEqual([["grants", new Map([[FLAG, false]])]]);
  });

  it("reads the text of each changed non-test source and no test file", async () => {
    const read = await sourcesOf(api, changed);
    expect([...read.texts]).toEqual([[SOURCE, "source text"]]);
  });

  it("reads the head application config of an app that a changed source names, and no other resource", async () => {
    const read = await sourcesOf(api, changed);
    expect([...(read.config ?? [])]).toEqual([
      [`${RESOURCES}/application.yaml`, CONFIG_TEXT],
    ]);
  });

  it("reads the application config of the module folder of a changed source, as .yml and .properties as well", async () => {
    const read = await sourcesOf(api, [
      ...changed,
      file(MODULE_SOURCE, [[add("class WorkerExtra {")]]),
    ]);
    expect([...(read.config ?? [])]).toEqual([
      [`${RESOURCES}/application.yaml`, CONFIG_TEXT],
      [`${MODULE_RESOURCES}/application.yml`, CONFIG_TEXT],
      [
        `${MODULE_RESOURCES}/application-local.properties`,
        "grants.worker-identity.enabled=false\n",
      ],
    ]);
  });

  it("gives no sources when no changed file is an app source", async () => {
    expect(
      await appDeclaredSourcesOf(api, REPO, HEAD, [
        file("docs/README.md", [[add("text")]]),
      ]),
    ).toBeUndefined();
  });

  it("adds no appDeclared gate when no changed file is an app source", async () => {
    expect(
      await appDeclaredGatesOf(api, REPO, HEAD, [
        file("docs/README.md", [[add("text")]]),
      ]),
    ).toEqual({});
  });

  it("leaves an app out of the declared flags when its flags file is not a flags list", async () => {
    const broken: Api = async (args) => {
      const target = args[args.length - 1] ?? "";
      return target.includes("apps/grants/flags.yaml")
        ? "not a flags file"
        : api(args);
    };
    const read = await sourcesOf(broken, changed);
    expect([...read.declared]).toEqual([]);
  });
});
