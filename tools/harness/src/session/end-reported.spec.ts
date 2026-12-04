import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { FakeTerminals, type TerminalError } from "../terminal/index.js";
import { terminalsFor } from "./backend.js";
import { killIfLive, notOurs, settleEnded } from "./end-on-hc.js";
import { endReported } from "./end-reported.js";

vi.mock("./backend.js", () => ({
  hcMessage: vi.fn((error: TerminalError) => error.error.message),
  terminalsFor: vi.fn(),
}));
vi.mock("./end-on-hc.js", () => ({
  notOurs: vi.fn(),
  killIfLive: vi.fn(),
  settleEnded: vi.fn(),
}));
vi.mock("./hc-ledger.js", () => ({ recordTerminalEvent: vi.fn() }));

const NAME = "triage-issue5";
const CLOCK = {};
const deps = { clock: CLOCK } as unknown as CliDeps;

let terminals: FakeTerminals;
let id: string;
const read = vi.fn();
const registry = { read, write: vi.fn() };
const record = (over: object = {}) =>
  read.mockResolvedValue({ name: NAME, terminal: id, reportSeq: 1, ...over });
const end = () => endReported(deps, registry, NAME);

async function start(label: string): Promise<string> {
  const started = await terminals.run({
    argv: ["claude"],
    cwd: "/repo",
    labels: { "kore-session": label },
  });
  if ("error" in started) {
    throw new Error(started.error.message);
  }
  return started.id;
}

beforeEach(async () => {
  vi.resetAllMocks();
  terminals = new FakeTerminals({});
  vi.mocked(terminalsFor).mockReturnValue(terminals);
  vi.mocked(killIfLive).mockImplementation(async (fake, _name, target) => {
    await fake.kill(target.id);
    return undefined;
  });
  id = await start(NAME);
});

describe("ending the terminal of a session whose report was read", () => {
  it("kills it, removes it and closes the record, for the terminal that created it", async () => {
    record();
    const remove = vi.spyOn(terminals, "remove");

    expect(await end()).toBeUndefined();

    expect(killIfLive).toHaveBeenCalledWith(
      terminals,
      NAME,
      expect.objectContaining({ id }),
    );
    expect(remove).toHaveBeenCalledWith(id);
    expect(settleEnded).toHaveBeenCalledWith(registry, CLOCK, NAME);
  });

  it.each([
    ["no report was read", { reportSeq: undefined }],
    ["the record is already closed", { closedAt: "then" }],
    ["it never had a terminal", { terminal: undefined }],
  ])("leaves the terminal alone when %s", async (_name, over) => {
    record(over);
    const remove = vi.spyOn(terminals, "remove");

    expect(await end()).toBeUndefined();
    expect(killIfLive).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("never ends a terminal that carries another session's label", async () => {
    id = await start("someone-else");
    record();
    const remove = vi.spyOn(terminals, "remove");

    const left = await end();

    expect(left).toContain(
      `Terminal ${id} is labelled kore-session=someone-else`,
    );
    expect(left).toContain("hc ls");
    expect(left).toContain(`delete .kore/state/sessions/${NAME}.json`);
    expect(left).not.toContain("hc kill");
    expect(left).not.toContain("hc rm");
    expect(killIfLive).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("leaves a terminal this process did not create, names it and keeps the record open", async () => {
    record();
    vi.mocked(notOurs).mockReturnValue(`terminal ${id} was left alone.`);
    const remove = vi.spyOn(terminals, "remove");

    const left = await end();

    expect(notOurs).toHaveBeenCalledWith(
      terminals,
      NAME,
      expect.objectContaining({ id }),
    );
    expect(left).toBe(`terminal ${id} was left alone.`);
    expect(killIfLive).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(settleEnded).not.toHaveBeenCalled();
  });

  it("closes the record of a terminal that is already gone", async () => {
    id = "t99";
    record();

    expect(await end()).toBeUndefined();
    expect(settleEnded).toHaveBeenCalled();
  });

  it("says how to end it by hand when hc refuses, and keeps the record open", async () => {
    record();
    vi.mocked(killIfLive).mockResolvedValue({ error: "refused" });

    expect(await end()).toBe(
      `refused. End it by hand: hc kill ${id}, then hc rm ${id}.`,
    );
    expect(settleEnded).not.toHaveBeenCalled();
  });
});
