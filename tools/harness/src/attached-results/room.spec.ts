import { loadavg } from "node:os";
import { describe, expect, it, vi } from "vitest";
import { NO_ROOM_EXIT, checkRoom, judgeRoom, machinePorts } from "./room.js";
import type { RoomPorts } from "./room.js";

const GIB = 2 ** 30;

vi.mock("node:os", () => ({
  loadavg: vi.fn(() => [7.25, 6, 5]),
  cpus: vi.fn(() => Array.from({ length: 32 }, () => ({}))),
  freemem: vi.fn(() => 12 * GIB),
}));

describe("judgeRoom: the load limit is 75 percent of the processors", () => {
  it("gives no room when the 1-minute load is 30 on 32 processors", () => {
    expect(judgeRoom({ load: 30, processors: 32, freeGiB: 40 })).toEqual({
      room: false,
      exit: NO_ROOM_EXIT,
      load: 30,
      processors: 32,
      loadLimit: 24,
      freeGiB: 40,
      minFreeGiB: 8,
      reason:
        "No room: the load is at or over the limit. The 1-minute load is 30.00 on 32 processors, and the limit is 24.00. Free memory is 40.0 GiB, and the minimum is 8.0 GiB. Run harness harness room again when the machine has room.",
    });
  });

  it("gives room at a load of 5 with 40 GiB free, and exits 0", () => {
    expect(judgeRoom({ load: 5, processors: 32, freeGiB: 40 })).toEqual({
      room: true,
      exit: 0,
      load: 5,
      processors: 32,
      loadLimit: 24,
      freeGiB: 40,
      minFreeGiB: 8,
      reason:
        "Room: the machine has room. The 1-minute load is 5.00 on 32 processors, and the limit is 24.00. Free memory is 40.0 GiB, and the minimum is 8.0 GiB.",
    });
  });

  it("gives no room at a load of exactly 24 on 32 processors", () => {
    expect(judgeRoom({ load: 24, processors: 32, freeGiB: 40 }).room).toBe(
      false,
    );
  });

  it("gives room at a load just under 24 on 32 processors", () => {
    expect(judgeRoom({ load: 23.99, processors: 32, freeGiB: 40 }).room).toBe(
      true,
    );
  });

  it("takes the limit from the processors of this machine, so 8 processors give a limit of 6", () => {
    expect(judgeRoom({ load: 6, processors: 8, freeGiB: 40 })).toMatchObject({
      room: false,
      loadLimit: 6,
    });
  });
});

describe("judgeRoom: free memory must be 8 GiB or more", () => {
  it("gives no room with 3 GiB free, even at a low load", () => {
    expect(judgeRoom({ load: 5, processors: 32, freeGiB: 3 })).toEqual({
      room: false,
      exit: NO_ROOM_EXIT,
      load: 5,
      processors: 32,
      loadLimit: 24,
      freeGiB: 3,
      minFreeGiB: 8,
      reason:
        "No room: free memory is under the minimum. The 1-minute load is 5.00 on 32 processors, and the limit is 24.00. Free memory is 3.0 GiB, and the minimum is 8.0 GiB. Run harness harness room again when the machine has room.",
    });
  });

  it("gives room with exactly 8 GiB free", () => {
    expect(judgeRoom({ load: 5, processors: 32, freeGiB: 8 }).room).toBe(true);
  });

  it("names both reasons when the load is high and the free memory is low", () => {
    expect(judgeRoom({ load: 30, processors: 32, freeGiB: 3 }).reason).toBe(
      "No room: the load is at or over the limit, and free memory is under the minimum. The 1-minute load is 30.00 on 32 processors, and the limit is 24.00. Free memory is 3.0 GiB, and the minimum is 8.0 GiB. Run harness harness room again when the machine has room.",
    );
  });
});

describe("checkRoom reads the machine through its ports", () => {
  it("reads the load, the processors and the free bytes once each, and judges them", () => {
    const loadAverage = vi.fn(() => 30);
    const processors = vi.fn(() => 32);
    const freeBytes = vi.fn(() => 40 * GIB);
    const ports: RoomPorts = { loadAverage, processors, freeBytes };

    expect(checkRoom(ports)).toMatchObject({
      room: false,
      exit: NO_ROOM_EXIT,
      load: 30,
    });
    expect(loadAverage).toHaveBeenCalledExactlyOnceWith();
    expect(processors).toHaveBeenCalledExactlyOnceWith();
    expect(freeBytes).toHaveBeenCalledExactlyOnceWith();
  });

  it("gives no room when the machine gives no load reading, and names that cause and its action", () => {
    vi.mocked(loadavg).mockReturnValueOnce([]);

    expect(checkRoom(machinePorts)).toMatchObject({
      room: false,
      exit: NO_ROOM_EXIT,
      reason:
        "No room: the load reading is missing. The 1-minute load is not readable on 32 processors, and the limit is 24.00. Free memory is 12.0 GiB, and the minimum is 8.0 GiB. Check that the host load can be read, such as /proc/loadavg on Linux, then run harness harness room again.",
    });
  });

  it("reads the 1-minute load, the processor count and the free memory of this machine", () => {
    expect(checkRoom(machinePorts)).toMatchObject({
      room: true,
      load: 7.25,
      processors: 32,
      freeGiB: 12,
    });
  });
});
