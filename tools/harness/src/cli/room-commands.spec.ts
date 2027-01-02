import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { roomCheck } from "./room-commands.js";
import type { Verdict } from "../attached-results/index.js";

const fakes = vi.hoisted(() => ({
  checkRoom: vi.fn(),
  machinePorts: {
    loadAverage: () => 0,
    processors: () => 0,
    freeBytes: () => 0,
  },
}));

vi.mock("../attached-results/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../attached-results/index.js")>()),
  checkRoom: fakes.checkRoom,
  machinePorts: fakes.machinePorts,
}));

const NO_ROOM_REASON =
  "No room: the load is at or over the limit. The 1-minute load is 30.00 on 32 processors, and the limit is 24.00. Free memory is 40.0 GiB, and the minimum is 8.0 GiB. Run harness harness room again when the machine has room.";
const ROOM_REASON =
  "Room: the machine has room. The 1-minute load is 5.00 on 32 processors, and the limit is 24.00. Free memory is 40.0 GiB, and the minimum is 8.0 GiB.";

const noRoom: Verdict = {
  room: false,
  exit: 75,
  load: 30,
  processors: 32,
  loadLimit: 24,
  freeGiB: 40,
  minFreeGiB: 8,
  reason: NO_ROOM_REASON,
};
const room: Verdict = {
  room: true,
  exit: 0,
  load: 5,
  processors: 32,
  loadLimit: 24,
  freeGiB: 40,
  minFreeGiB: 8,
  reason: ROOM_REASON,
};

beforeEach(() => {
  fakes.checkRoom.mockReset();
});

describe("harness harness room", () => {
  it("prints the reason and exits 0 when the machine has room", async () => {
    fakes.checkRoom.mockReturnValueOnce(room);
    const stdout = vi.fn<(text: string) => void>();

    expect(await roomCheck.run(contextWith({ stdout }, {}, false))).toBe(0);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(`${ROOM_REASON}\n`);
  });

  it("prints the reason with both numbers and exits 75 when the machine has no room", async () => {
    fakes.checkRoom.mockReturnValueOnce(noRoom);
    const stdout = vi.fn<(text: string) => void>();

    expect(await roomCheck.run(contextWith({ stdout }, {}, false))).toBe(75);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(`${NO_ROOM_REASON}\n`);
  });

  it("reads the machine through its ports, once per run", async () => {
    fakes.checkRoom.mockReturnValueOnce(room);
    const stdout = vi.fn<(text: string) => void>();

    await roomCheck.run(contextWith({ stdout }, {}, false));
    expect(fakes.checkRoom).toHaveBeenCalledExactlyOnceWith(fakes.machinePorts);
  });

  it("prints the whole verdict as one JSON object under --json, and exits 75 for no room", async () => {
    fakes.checkRoom.mockReturnValueOnce(noRoom);
    const stdout = vi.fn<(text: string) => void>();

    expect(await roomCheck.run(contextWith({ stdout }, {}, true))).toBe(75);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `${JSON.stringify(noRoom)}\n`,
    );
  });

  it("carries a help record that names exit 0 for room and exit 75 for no room", () => {
    expect(roomCheck.help?.exits).toEqual([
      { code: 0, meaning: expect.any(String) },
      { code: 75, meaning: expect.any(String) },
    ]);
    expect(roomCheck.help?.effects.kind).toBe("read-only");
  });
});
