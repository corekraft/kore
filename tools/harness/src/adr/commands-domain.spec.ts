import { beforeEach, describe, expect, it, vi } from "vitest";
import { Adrs, AdrError, type AdrReport } from "./adr.js";
import { adrCommands } from "./commands.js";
import { ROOT, fakeDeps } from "./adr-support.js";
import { charterOnMain, domainSlug } from "./domain.js";
import { Supersession } from "./supersede.js";

vi.mock("./adr.js", async (original) => ({
  ...(await original<typeof import("./adr.js")>()),
  Adrs: vi.fn(),
}));
vi.mock("./domain.js", () => ({
  domainSlug: vi.fn(),
  charterOnMain: vi.fn(),
}));
vi.mock("./lookup.js", () => ({ adrPathByNumber: vi.fn() }));
vi.mock("./move-command.js", () => ({ moveCommand: {} }));
vi.mock("./supersede.js", () => ({ Supersession: vi.fn() }));

const create = vi.fn<Adrs["create"]>();

const ADR_REPORT: AdrReport = {
  dryRun: false,
  number: "0004",
  files: [
    {
      path: "docs/domains/identity/decisions/0004-tools.md",
      lines: [
        { number: 1, text: "---" },
        { number: 16, text: "## Consequences" },
      ],
    },
    { path: "docs/index.md", lines: [{ number: 11, text: "- entry" }] },
  ],
};

const NEW_INPUT = {
  title: "Tools",
  summary: "Tools are great.",
  status: "proposed",
  source: "infra/plans/x.md#step-1",
};

const NEW_OPTIONS = { ...NEW_INPUT };

function command(name: string) {
  const found = adrCommands[name];
  if (found === undefined) {
    throw new Error(`no ${name} command`);
  }
  return found;
}

beforeEach(() => {
  vi.mocked(Adrs).mockImplementation(function () {
    return { create } as unknown as Adrs;
  });
  vi.mocked(Supersession).mockImplementation(function () {
    return { supersede: vi.fn() } as unknown as Supersession;
  });
  create.mockResolvedValue(ADR_REPORT);
  vi.mocked(domainSlug).mockImplementation((value) => value);
  vi.mocked(charterOnMain).mockResolvedValue(true);
});

describe("adr new --domain through the command table", () => {
  it("checks the trimmed slug, asks whether its charter is on main, and passes both to the ADR", async () => {
    const { deps } = fakeDeps();
    expect(
      await command("new").run({
        json: false,
        options: { ...NEW_OPTIONS, domain: " identity " },
        deps,
      }),
    ).toBe(0);
    expect(domainSlug).toHaveBeenCalledWith("identity");
    expect(charterOnMain).toHaveBeenCalledWith(deps.runner, ROOT, "identity");
    expect(create.mock.calls[0]?.[0]).toEqual({
      ...NEW_INPUT,
      domain: { slug: "identity", charterOnMain: true },
    });
  });

  it("passes charterOnMain false through, so the ADR falls back to the root", async () => {
    const { deps } = fakeDeps();
    vi.mocked(charterOnMain).mockResolvedValue(false);
    await command("new").run({
      json: false,
      options: { ...NEW_OPTIONS, domain: "identity" },
      deps,
    });
    expect(create.mock.calls[0]?.[0]).toEqual({
      ...NEW_INPUT,
      domain: { slug: "identity", charterOnMain: false },
    });
  });

  it("asks git nothing and passes no domain when --domain is not given", async () => {
    const { deps } = fakeDeps();
    await command("new").run({ json: false, options: NEW_OPTIONS, deps });
    expect(domainSlug).not.toHaveBeenCalled();
    expect(charterOnMain).not.toHaveBeenCalled();
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("domain");
  });

  it("names a bad --domain and exits 1 without asking git or creating", async () => {
    const { deps, mocks } = fakeDeps();
    vi.mocked(domainSlug).mockImplementation(() => {
      throw new AdrError(
        '"Identity" is not a domain slug; pass one from docs/domains/context-map.md, such as cli.',
      );
    });
    expect(
      await command("new").run({
        json: false,
        options: { ...NEW_OPTIONS, domain: "Identity" },
        deps,
      }),
    ).toBe(1);
    expect(mocks.stderr).toHaveBeenCalledWith(
      '"Identity" is not a domain slug; pass one from docs/domains/context-map.md, such as cli.\n',
    );
    expect(charterOnMain).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("prints the note on its own line before what it wrote", async () => {
    const { deps, mocks } = fakeDeps();
    create.mockResolvedValue({ ...ADR_REPORT, note: "Note: why it is here." });
    await command("new").run({ json: false, options: NEW_OPTIONS, deps });
    expect(mocks.stdout).toHaveBeenCalledWith(
      "Note: why it is here.\nWrote docs/domains/identity/decisions/0004-tools.md (lines 1-16)\nWrote docs/index.md (lines 11-11)\n",
    );
  });
});
