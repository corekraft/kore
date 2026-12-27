import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { failed, fakeRunner, ok } from "./fake-runner-support.js";
import { judgeKoreSetup } from "./judge-kore-setup.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "npm said no"),
}));

const CHECKOUT = "/repo";
const KORE = "/repo/tools/kore";
const NODE_MODULES = "/repo/tools/kore/node_modules";
const FIND =
  "find tools/kore/src tools/kore/package.json tools/kore/tsconfig.json -newer tools/kore/dist/src/cli/cli.js -print -quit";
const CI = "npm ci";
const BUILD = "npm run build --silent";

const exists = vi.fn<(path: string) => Promise<boolean>>();

const lines = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map(
    (call) => `${String(call[0])} ${(call[1] as string[]).join(" ")}`,
  );

const cwds = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map((call) => (call[2] as { cwd: string }).cwd);

const missing = (line: string) =>
  line === FIND ? failed("find: No such file or directory") : ok();

const current = () => ok();

const stale = (line: string) =>
  line === FIND ? ok("tools/kore/src/cli/cli.ts\n") : ok();

function setup(reply: (line: string, cwd?: string) => ReturnType<typeof ok>) {
  const fake = fakeRunner((command, args, options) =>
    reply(`${command} ${args.join(" ")}`, options?.cwd),
  );
  const deps = {
    runner: fake.runner,
    fs: { exists },
  } as unknown as CliDeps;
  return { deps, fake };
}

beforeEach(() => {
  vi.resetAllMocks();
  exists.mockResolvedValue(true);
});

describe("judgeKoreSetup", () => {
  it("builds the kore CLI in the judge's checkout when no kore CLI is built yet", async () => {
    const { deps, fake } = setup((line) => missing(line));
    expect(await judgeKoreSetup(deps, "judge", CHECKOUT)).toBeUndefined();
    expect(lines(fake.run)).toEqual([FIND, BUILD]);
    expect(cwds(fake.run)).toEqual([CHECKOUT, KORE]);
  });

  it("rebuilds the kore CLI when a kore source is newer than it", async () => {
    const { deps, fake } = setup((line) => stale(line));
    expect(await judgeKoreSetup(deps, "judge", CHECKOUT)).toBeUndefined();
    expect(lines(fake.run)).toEqual([FIND, BUILD]);
  });

  it("installs the kore dependencies before building when its node_modules is missing", async () => {
    exists.mockImplementation((path) => Promise.resolve(path !== NODE_MODULES));
    const { deps, fake } = setup((line) => missing(line));
    expect(await judgeKoreSetup(deps, "judge", CHECKOUT)).toBeUndefined();
    expect(lines(fake.run)).toEqual([FIND, CI, BUILD]);
    expect(cwds(fake.run)).toEqual([CHECKOUT, KORE, KORE]);
  });

  it("skips the npm ci and the build when the kore CLI is current", async () => {
    exists.mockResolvedValue(false);
    const { deps, fake } = setup(() => current());
    expect(await judgeKoreSetup(deps, "judge", CHECKOUT)).toBeUndefined();
    expect(lines(fake.run)).toEqual([FIND]);
  });

  it("runs nothing for a role other than judge", async () => {
    const { deps, fake } = setup((line) => missing(line));
    expect(await judgeKoreSetup(deps, "writer", CHECKOUT)).toBeUndefined();
    expect(fake.run).not.toHaveBeenCalled();
    expect(exists).not.toHaveBeenCalled();
  });

  it("refuses when npm ci fails in tools/kore, and builds nothing", async () => {
    exists.mockResolvedValue(false);
    const { deps, fake } = setup((line) =>
      line === CI ? failed("boom") : missing(line),
    );
    expect(await judgeKoreSetup(deps, "judge", CHECKOUT)).toBe(
      `npm ci failed in tools/kore of the judge's checkout ${CHECKOUT}: npm said no. Run \`npm ci\` in tools/kore to see the install error, then spawn the judge again.`,
    );
    expect(lines(fake.run)).toEqual([FIND, CI]);
  });

  it("refuses when the build fails, and names npm run build in tools/kore", async () => {
    const { deps, fake } = setup((line, cwd) =>
      line === BUILD && cwd === KORE ? failed("boom") : missing(line),
    );
    expect(await judgeKoreSetup(deps, "judge", CHECKOUT)).toBe(
      `Building the kore CLI failed in ${CHECKOUT}: npm said no. Run \`npm run build\` in tools/kore to see the compile error, then spawn the judge again. Until the kore CLI is built, the judge's hostname claim check refuses every claim change.`,
    );
    expect(lines(fake.run)).toEqual([FIND, BUILD]);
  });
});
