import { describe, expect, it, vi } from "vitest";
import { FakeTerminals, terminalError } from "../terminal/index.js";
import { isSessionClosed } from "./session-closed.js";
import type { SessionRecord } from "./registry.js";

const CLOSED_AT = "2026-11-15T11:30:00.000Z";

/** An hc record that names terminal t1 and was not closed. A spec overrides only what it reads. */
function hcRecord(over: Partial<SessionRecord> = {}): SessionRecord {
  return {
    version: 1,
    backend: "hc",
    name: "image-trust-reader",
    paneId: "",
    terminal: "t1",
    model: "claude-sonnet-5-5",
    role: "reader",
    effort: "high",
    createdAt: "2026-11-15T11:00:00.000Z",
    ...over,
  };
}

/** An hc record that names no terminal id, as a record written before its start was recorded would. */
function hcRecordWithoutTerminal(starting?: boolean): SessionRecord {
  const record = hcRecord(starting === undefined ? {} : { starting });
  delete record.terminal;
  return record;
}

/** A record with no backend, which is herdr: the record names no terminal. */
function herdrRecord(): SessionRecord {
  const record = hcRecord();
  delete record.backend;
  delete record.terminal;
  return record;
}

describe("isSessionClosed treats a session as closed once its hc terminal is finished or gone", () => {
  it("is closed when its terminal has finished", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({ argv: ["claude"], cwd: "/work" });
    terminals.finish("t1", 0);

    await expect(isSessionClosed(hcRecord(), terminals)).resolves.toBe(true);
  });

  it("is closed when its terminal is not found, since it was removed", async () => {
    const terminals = new FakeTerminals();

    await expect(isSessionClosed(hcRecord(), terminals)).resolves.toBe(true);
  });

  it("is open while its terminal is live, so its name stays blocked", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({ argv: ["claude"], cwd: "/work" });

    await expect(isSessionClosed(hcRecord(), terminals)).resolves.toBe(false);
  });

  it("is open when hc fails with another error, so a failing lookup never frees the name", async () => {
    const terminals = new FakeTerminals();
    vi.spyOn(terminals, "get").mockResolvedValue(
      terminalError("unavailable", "hc is not running", "start hc"),
    );

    await expect(isSessionClosed(hcRecord(), terminals)).resolves.toBe(false);
  });

  it("is closed when its record carries closedAt, whatever its terminal does", async () => {
    const terminals = new FakeTerminals();
    await terminals.run({ argv: ["claude"], cwd: "/work" });

    await expect(
      isSessionClosed(hcRecord({ closedAt: CLOSED_AT }), terminals),
    ).resolves.toBe(true);
  });

  it("reads no terminal for a record that has closedAt", async () => {
    const terminals = new FakeTerminals();
    const get = vi.spyOn(terminals, "get");

    await isSessionClosed(hcRecord({ closedAt: CLOSED_AT }), terminals);

    expect(get).not.toHaveBeenCalled();
  });

  it("is open for an hc record that is still starting and names no terminal yet", async () => {
    const terminals = new FakeTerminals();
    const get = vi.spyOn(terminals, "get");

    await expect(
      isSessionClosed(hcRecordWithoutTerminal(true), terminals),
    ).resolves.toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  it("is closed for an hc record that names no terminal and is not starting", async () => {
    const terminals = new FakeTerminals();

    await expect(
      isSessionClosed(hcRecordWithoutTerminal(), terminals),
    ).resolves.toBe(true);
  });

  it("keeps a record with no backend open until it is closed, and reads no terminal for it", async () => {
    const terminals = new FakeTerminals();
    const get = vi.spyOn(terminals, "get");

    await expect(isSessionClosed(herdrRecord(), terminals)).resolves.toBe(
      false,
    );
    expect(get).not.toHaveBeenCalled();
  });
});
