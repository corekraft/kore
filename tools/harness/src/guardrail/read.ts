import { dirname } from "node:path";
import type { FileSystem } from "../runtime/index.js";
import {
  MissingInventoryError,
  INVENTORY_PATH,
  parseInventory,
  type Inventory,
} from "./inventory.js";

export async function readInventory(
  readFile: FileSystem["readFile"],
  root: string,
): Promise<Inventory> {
  const path = `${root}/${INVENTORY_PATH}`;
  let text: string;
  try {
    text = await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `cannot read ${path}: ${reason}. Fix: make it a readable file, then rerun.`,
        { cause: error },
      );
    }
    throw new MissingInventoryError(
      `${INVENTORY_PATH} is missing, so no guard rule has a declared mode. Restore it from git, then rerun.`,
    );
  }
  return parseInventory(text);
}

export async function findInventory(
  readFile: FileSystem["readFile"],
  start: string,
): Promise<Inventory> {
  let dir = start;
  for (;;) {
    try {
      return await readInventory(readFile, dir);
    } catch (error) {
      const parent = dirname(dir);
      if (!(error instanceof MissingInventoryError)) {
        throw error;
      }
      if (parent === dir) {
        return await readInventory(readFile, start);
      }
      dir = parent;
    }
  }
}
