import { join } from "node:path";

export const INVENTORY_PATH = "infra/hosts/vps/inventory.yaml";

export const WINDOW_HOST = "kore-vps";

const WINDOW_KEY = "k3s_maintenance_window";

const DAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export interface MaintenanceWindow {
  weekday: string;
  hourUtc: number;
}

export type MaintenanceRead =
  { window: MaintenanceWindow } | { unreadable: string };

export class InventoryError extends Error {}

export interface BlockMap {
  [key: string]: Block;
}

export type Block = string | BlockMap;

const KEY_LINE = /^([A-Za-z0-9_][A-Za-z0-9_.-]*):(?: +(.*))?$/;

interface Frame {
  indent: number;
  map: BlockMap;
}

function fail(line: number, reason: string): never {
  throw new InventoryError(`line ${line} ${reason}`);
}

function indentOf(line: string, number: number): number {
  if (line.includes("\t")) {
    fail(number, "is indented with a tab; only spaces indent this reader");
  }
  return line.length - line.trimStart().length;
}

function keyOf(line: string, number: number): [string, string | undefined] {
  const match = KEY_LINE.exec(line.trim());
  if (match === null) {
    fail(number, "is not a key: value line, a list item or a flow value");
  }
  return [match[1] ?? "", match[2]];
}

function place(
  open: Frame[],
  key: string,
  value: string | undefined,
  indent: number,
  number: number,
): number | undefined {
  while ((open.at(-1)?.indent ?? -1) >= indent) {
    open.pop();
  }
  const parent = open.at(-1)?.map ?? {};
  if (Object.hasOwn(parent, key)) {
    fail(number, `repeats the key ${key}`);
  }
  if (value !== undefined) {
    parent[key] = value.trim();
    return indent;
  }
  const child: BlockMap = {};
  parent[key] = child;
  open.push({ indent, map: child });
  return undefined;
}

export function parseBlockMap(text: string): BlockMap {
  const root: BlockMap = {};
  const open: Frame[] = [{ indent: -1, map: root }];
  let valueIndent: number | undefined;
  text.split("\n").forEach((raw, index) => {
    const line = raw.trimEnd();
    const number = index + 1;
    if (line.trim() === "" || line.trimStart().startsWith("#")) {
      return;
    }
    const indent = indentOf(line, number);
    if (valueIndent !== undefined && indent > valueIndent) {
      fail(number, "is indented under a key that already has a value");
    }
    const [key, value] = keyOf(line, number);
    valueIndent = place(open, key, value, indent, number);
  });
  return root;
}

function entry(node: Block | undefined, key: string): Block | undefined {
  return typeof node === "object" && Object.hasOwn(node, key)
    ? node[key]
    : undefined;
}

function scalar(node: Block | undefined): string | undefined {
  return typeof node === "string"
    ? node.replace(/^(["'])(.*)\1$/, "$2")
    : undefined;
}

export function windowOf(inventory: BlockMap): MaintenanceRead {
  const host = entry(entry(entry(inventory, "all"), "hosts"), WINDOW_HOST);
  if (host === undefined) {
    return {
      unreadable: `${WINDOW_HOST} is not a host in ${INVENTORY_PATH}`,
    };
  }
  const window = entry(host, WINDOW_KEY);
  if (window === undefined) {
    return {
      unreadable: `${WINDOW_HOST} has no ${WINDOW_KEY} in ${INVENTORY_PATH}`,
    };
  }
  const weekday = scalar(entry(window, "weekday"))?.toLowerCase();
  if (weekday === undefined || !DAYS.includes(weekday)) {
    return {
      unreadable: `${WINDOW_KEY}.weekday in ${INVENTORY_PATH} is not a day name`,
    };
  }
  const hour = scalar(entry(window, "hour_utc"));
  const hourUtc =
    hour !== undefined && /^\d{1,2}$/.test(hour) ? Number(hour) : Number.NaN;
  if (!(hourUtc >= 0 && hourUtc <= 23)) {
    return {
      unreadable: `${WINDOW_KEY}.hour_utc in ${INVENTORY_PATH} is not a whole hour from 0 to 23`,
    };
  }
  return { window: { weekday, hourUtc } };
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export async function readMaintenance(
  readFile: (path: string) => Promise<string>,
  root: string,
): Promise<MaintenanceRead> {
  const path = join(root, INVENTORY_PATH);
  let content: string;
  try {
    content = await readFile(path);
  } catch (cause) {
    return { unreadable: `cannot read ${path}: ${messageOf(cause)}` };
  }
  let inventory: BlockMap;
  try {
    inventory = parseBlockMap(content);
  } catch (cause) {
    if (cause instanceof InventoryError) {
      return { unreadable: `${path} ${cause.message}` };
    }
    throw cause;
  }
  return windowOf(inventory);
}

function unreadableRefusal(reason: string): string {
  return `--window refused: the scheduled reboot window cannot be read: ${reason}. Nothing was notified or stopped. No inventory holds the window since the kore-vps host was removed, so --window refuses until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes it. Do not restore the removed host to read the window. Leave out --window: run harness panes stop --yes, and let each other pane's creator close it.`;
}

function inWindow(window: MaintenanceWindow, at: Date): boolean {
  return (
    DAYS[at.getUTCDay()] === window.weekday &&
    at.getUTCHours() === window.hourUtc
  );
}

function closedRefusal(window: MaintenanceWindow, at: Date): string {
  const weekday = DAYS[at.getUTCDay()] ?? "";
  return `--window refused: the scheduled reboot window is ${window.weekday} at hour ${window.hourUtc} UTC, as ${INVENTORY_PATH} names it under ${WINDOW_HOST}, and the clock reads ${weekday} at hour ${at.getUTCHours()} UTC. Nothing was notified or stopped. --window refuses until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes it.`;
}

export function windowRefusal(
  read: MaintenanceRead | undefined,
  now: string,
  graceMs: number,
): string | undefined {
  if (read === undefined) {
    return unreadableRefusal("no window reader was given");
  }
  if ("unreadable" in read) {
    return unreadableRefusal(read.unreadable);
  }
  const start = new Date(now);
  if (!inWindow(read.window, start)) {
    return closedRefusal(read.window, start);
  }
  const deadline = new Date(start.getTime() + graceMs);
  if (!inWindow(read.window, deadline)) {
    return `--window refused: the grace period would end at ${deadline.toISOString()}, after the scheduled reboot window of ${read.window.weekday} at hour ${read.window.hourUtc} UTC that ${INVENTORY_PATH} names under ${WINDOW_HOST}, so a pane could be stopped outside it. Nothing was notified or stopped. --window refuses until [Remove the --window path of harness panes, whose only caller is removed](https://github.com/corekraft/kore/issues/8249) removes it.`;
  }
  return undefined;
}
