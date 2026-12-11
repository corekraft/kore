import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const KERNEL_REBOOT_FLAG = "kernel-reboot-in-window";

export const BRIEF_FILE_FLAG = "panes-stop-brief-file";

const ENVIRONMENT = "vps";

const LOCAL = "local";

async function flagOn(
  fs: FileSystem,
  base: string,
  environment: string,
  flag: string,
): Promise<boolean> {
  if (!(await environments(fs, base)).includes(environment)) {
    return false;
  }
  const overlay = await readOverlay(fs, base, environment);
  return overlay.features[flag] === true;
}

export function kernelRebootOn(fs: FileSystem, base: string): Promise<boolean> {
  return flagOn(fs, base, ENVIRONMENT, KERNEL_REBOOT_FLAG);
}

export function briefFileOn(fs: FileSystem, base: string): Promise<boolean> {
  return flagOn(fs, base, LOCAL, BRIEF_FILE_FLAG);
}
