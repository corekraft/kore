import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const KERNEL_REBOOT_FLAG = "kernel-reboot-in-window";

const ENVIRONMENT = "vps";

export async function kernelRebootOn(
  fs: FileSystem,
  base: string,
): Promise<boolean> {
  if (!(await environments(fs, base)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, base, ENVIRONMENT);
  return overlay.features[KERNEL_REBOOT_FLAG] === true;
}
