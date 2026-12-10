import { describe, expect, it } from "vitest";
import { errno, fakeFileSystem } from "./flag-support.js";
import {
  flagStatePath,
  readFlagState,
  renderFlagState,
} from "./app-flag-state.js";
import { FlagError } from "./overlay.js";

const ROOT = "/repo";
const PATH = "infra/environments/vps/flags/leads.json";

describe("flagStatePath names the state file of an app in an environment", () => {
  it("puts the file under the environment's flags directory, named for the app", () => {
    expect(flagStatePath("vps", "leads")).toBe(PATH);
  });
});

describe("readFlagState reads the flags an app's state file declares", () => {
  it("returns the path and each flag with its state", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: '{"flags": {"leads.new-checkout": false}}',
    });

    expect(await readFlagState(fs, ROOT, "vps", "leads")).toEqual({
      path: PATH,
      flags: { "leads.new-checkout": false },
    });
  });
});

describe("readFlagState refuses a state file it cannot read", () => {
  it("refuses an app with no state file, and says the decider adds it through a pull request the judge merges", async () => {
    const fs = fakeFileSystem({});

    await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
      new FlagError(
        `${PATH} does not exist, so no app flag of leads is declared in vps. The platform writes this file through a pull request the judge merges, so do not write it by hand. Ask the decider to add it in a pull request the judge merges, then rerun.`,
      ),
    );
  });

  it("refuses a state file that is not JSON, and never reads it as no flags", async () => {
    const fs = fakeFileSystem({ [`${ROOT}/${PATH}`]: "flags: {}" });

    await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
      `${PATH} is not JSON, so its flags cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  });

  it("refuses a state file with a key other than flags, since a Helm values file takes any key", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: '{"flags": {}, "replicaCount": 9}',
    });

    await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
      `${PATH} has the key replicaCount; the only key it may hold is flags. The platform writes this file; restore it from git, then rerun.`,
    );
  });

  it("refuses a state file with no flags key, and never reads it as no flags", async () => {
    const fs = fakeFileSystem({ [`${ROOT}/${PATH}`]: "{}" });

    await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
      `${PATH} has no flags key, so its flags cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  });

  it("refuses a flag whose state is not a boolean", async () => {
    const fs = fakeFileSystem({
      [`${ROOT}/${PATH}`]: '{"flags": {"leads.new-checkout": "on"}}',
    });

    await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
      `${PATH} sets leads.new-checkout to "on"; a flag is true or false. The platform writes this file; restore it from git, then rerun.`,
    );
  });

  it.each([
    ["a number", "5"],
    ["true", "true"],
    ["null", "null"],
    ["an array of booleans", "[true, false]"],
  ])(
    "refuses a flags value that is %s, since it is not a map of flag to state",
    async (_case, flags) => {
      const fs = fakeFileSystem({
        [`${ROOT}/${PATH}`]: `{"flags": ${flags}}`,
      });

      await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
        `${PATH} has flags that is not an object of flag name to true or false. The platform writes this file; restore it from git, then rerun.`,
      );
    },
  );

  it("rethrows a read it cannot explain, rather than reading the file as absent", async () => {
    const fs = fakeFileSystem(
      {},
      {
        readFile: () => Promise.reject(errno("EACCES", "permission denied")),
      },
    );

    await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
      "permission denied",
    );
  });
});

describe("readFlagState refuses a state file whose top level is not an object", () => {
  it.each([
    ["an array", "[]"],
    ["null", "null"],
    ["a string", '"x"'],
  ])(
    "refuses a state file whose top level is %s, since its flags are read from a JSON object",
    async (_case, content) => {
      const fs = fakeFileSystem({ [`${ROOT}/${PATH}`]: content });

      await expect(readFlagState(fs, ROOT, "vps", "leads")).rejects.toThrow(
        `${PATH} is not a JSON object, so its flags cannot be read. The platform writes this file; restore it from git, then rerun.`,
      );
    },
  );
});

describe("renderFlagState writes the flags as the state file's one key", () => {
  it("renders the flags under the flags key, one JSON object ending in a newline", () => {
    expect(renderFlagState({ "leads.new-checkout": true })).toBe(
      '{\n  "flags": {\n    "leads.new-checkout": true\n  }\n}\n',
    );
  });
});
