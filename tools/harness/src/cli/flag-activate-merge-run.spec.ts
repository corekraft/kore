import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  flagRequires,
  parseManifest,
  readManifestText,
  readOverlay,
  withFlagOn,
  type Overlay,
} from "../flag/index.js";
import { activate } from "./flag-activate-command.js";
import { openLedger } from "./ledger-commands.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("./ledger-commands.js");
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  flagRequires: vi.fn(),
  parseManifest: vi.fn(),
  readManifestText: vi.fn(),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const OTHER = "platform-shared-gateway";
const VPS_PATH = "infra/environments/vps/environment.yaml";

function overlay(
  environment: string,
  features: Record<string, boolean>,
  production = true,
): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features,
    production,
  };
}

function setOverlays(target: Overlay, merge = true) {
  const local = overlay("local", { "flag-activate-accepts-merge-run": merge });
  vi.mocked(readOverlay).mockImplementation((_fs, _root, environment) =>
    Promise.resolve(environment === "local" ? local : target),
  );
}

const mergeRun = (environment = "vps", source = "merge-run") =>
  fakeContext({
    options: { environment, source },
    operand: FLAG,
  });

beforeEach(() => {
  vi.mocked(readManifestText).mockResolvedValue('{"flags":[]}');
  vi.mocked(parseManifest).mockReturnValue([
    { name: FLAG, applies: ["vps", "local"] },
  ] as never);
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  setOverlays(overlay("vps", { [FLAG]: false }));
});

describe("flag activate --source merge-run refuses a request it may not serve", () => {
  it("refuses while the merge-run flag is off in local, leaving the overlay unchanged", async () => {
    setOverlays(overlay("vps", { [FLAG]: false }), false);
    const { context, err, writeFile } = mergeRun();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      `--source merge-run is not available: flag-activate-accepts-merge-run is off in infra/environments/local/environment.yaml, so ${VPS_PATH} is unchanged. Run \`harness flag activate ${FLAG} --environment vps\` without --source.\n`,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a source other than merge-run and names the value it was given", async () => {
    const { context, err, writeFile } = mergeRun("vps", "clearance");
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      "--source takes only merge-run; it is `clearance`. Pass --source merge-run, or omit --source, then rerun.\n",
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses merge-run in an environment other than vps, leaving its overlay unchanged", async () => {
    setOverlays(overlay("managed-example", { [FLAG]: false }));
    const { context, err, writeFile } = mergeRun("managed-example");
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      "--source merge-run is for the vps environment only, and only when its overlay is marked production; managed-example is not, so infra/environments/managed-example/environment.yaml is unchanged. Rerun without --source to use a live run.\n",
    );
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("flag activate --source merge-run checks a flag before it writes its overlay", () => {
  it("refuses a flag the overlay does not declare, through the same check as a plain activation", async () => {
    setOverlays(overlay("vps", {}));
    const { context, err, writeFile } = mergeRun();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toContain(`${VPS_PATH} does not declare flag "${FLAG}".`);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a flag whose catalog entry does not apply to vps", async () => {
    vi.mocked(parseManifest).mockReturnValue([
      { name: FLAG, applies: ["local"] },
    ] as never);
    const { context, err, writeFile } = mergeRun();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      `${FLAG} does not apply to vps (infra/catalog/flags.yaml lists local), so ${VPS_PATH} is unchanged. Pass a flag that applies to vps, or check the flag name, then rerun.\n`,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a flag that is already on in vps, since there is no merge to run", async () => {
    setOverlays(overlay("vps", { [FLAG]: true }));
    const { context, err, writeFile } = mergeRun();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      `${FLAG} is already on in vps, so there is no merge to run; ${VPS_PATH} is unchanged. Rerun without --source; that path repairs a missing ledger event.\n`,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a second flag that is on in vps with no recorded activation", async () => {
    setOverlays(overlay("vps", { [FLAG]: false, [OTHER]: true }));
    const { context, err, writeFile } = mergeRun();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      `One new flag per merge: ${OTHER} is on in vps with no recorded activation, so ${VPS_PATH} is unchanged. Turn them off or record their activation, then rerun.\n`,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("writes the overlay with the flag on, names the merge as its run, and records no ledger event", async () => {
    setOverlays(overlay("vps", { [FLAG]: false, [OTHER]: true }));
    const ledger = fakeLedger([{ label: `${OTHER}@vps` }]);
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, out, writeFile } = mergeRun();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile.mock.calls).toEqual([[`/repo/${VPS_PATH}`, "TURNED ON"]]);
    expect(ledger.write).not.toHaveBeenCalled();
    expect(out()).toBe(
      `Flag ${FLAG} is on in vps; the merge is its run, and its outcome follows once a verification outcome is recorded.\n`,
    );
  });
});
