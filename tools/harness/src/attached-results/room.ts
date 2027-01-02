import { cpus, freemem, loadavg } from "node:os";

export const NO_ROOM_EXIT = 75;

const LOAD_SHARE = 0.75;
const MIN_FREE_GIB = 8;
const BYTES_PER_GIB = 2 ** 30;

export interface Readings {
  load: number;
  processors: number;
  freeGiB: number;
}

export interface RoomPorts {
  loadAverage(): number;
  processors(): number;
  freeBytes(): number;
}

export interface Verdict {
  room: boolean;
  exit: number;
  load: number;
  processors: number;
  loadLimit: number;
  freeGiB: number;
  minFreeGiB: number;
  reason: string;
}

export const machinePorts: RoomPorts = {
  loadAverage: () => loadavg()[0] ?? Number.POSITIVE_INFINITY,
  processors: () => cpus().length,
  freeBytes: () => freemem(),
};

function reasonOf(
  room: boolean,
  loadBusy: boolean,
  memoryShort: boolean,
  figures: string,
): string {
  if (room) {
    return `Room: the machine has room. ${figures}`;
  }
  const because = [
    loadBusy && "the load is at or over the limit",
    memoryShort && "free memory is under the minimum",
  ]
    .filter((cause) => typeof cause === "string")
    .join(", and ");
  return `No room: ${because}. ${figures} Run harness harness room again when the machine has room.`;
}

export function judgeRoom(readings: Readings): Verdict {
  const loadLimit = readings.processors * LOAD_SHARE;
  const loadBusy = readings.load >= loadLimit;
  const memoryShort = readings.freeGiB < MIN_FREE_GIB;
  const room = !loadBusy && !memoryShort;
  const figures =
    `The 1-minute load is ${readings.load.toFixed(2)} on ${readings.processors} processors, ` +
    `and the limit is ${loadLimit.toFixed(2)}. ` +
    `Free memory is ${readings.freeGiB.toFixed(1)} GiB, ` +
    `and the minimum is ${MIN_FREE_GIB.toFixed(1)} GiB.`;
  return {
    room,
    exit: room ? 0 : NO_ROOM_EXIT,
    load: readings.load,
    processors: readings.processors,
    loadLimit,
    freeGiB: readings.freeGiB,
    minFreeGiB: MIN_FREE_GIB,
    reason: reasonOf(room, loadBusy, memoryShort, figures),
  };
}

export function checkRoom(ports: RoomPorts): Verdict {
  return judgeRoom({
    load: ports.loadAverage(),
    processors: ports.processors(),
    freeGiB: ports.freeBytes() / BYTES_PER_GIB,
  });
}
