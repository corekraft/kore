import { sandboxRowFits } from './snapshot-check';
import type { SandboxBlock, SandboxItem } from './verdict';

export function shownRowsOf(block: SandboxBlock): SandboxItem[] {
  return block.items.filter((item) => sandboxRowFits(item));
}

export function notShownOf(block: SandboxBlock): number {
  return Math.max(0, block.total - shownRowsOf(block).length);
}
