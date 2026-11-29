import { vi } from "vitest";
import {
  expediteSet,
  isOwnerGated,
  issueDescription,
  laneOf,
  prDescription,
  prRefs,
  priorityOf,
} from "./placement.js";

/** Stubs the placement helpers the planner calls, so its spec tests the planner alone. */
export function stubPlacement(): void {
  vi.mocked(laneOf).mockImplementation((_n, labels) =>
    labels.includes("placed") ? "x" : undefined,
  );
  vi.mocked(isOwnerGated).mockImplementation(
    (labels) =>
      labels.includes("ready-for-human") || labels.includes("needs-info"),
  );
  vi.mocked(expediteSet).mockReturnValue(new Set());
  stubPriority();
  stubText();
}

function stubPriority(): void {
  vi.mocked(priorityOf).mockImplementation((item) => {
    if (item.pr) {
      return 0;
    }
    if (item.owner || item.expedite) {
      return 1;
    }
    return 2;
  });
}

function stubText(): void {
  vi.mocked(issueDescription).mockImplementation(
    (n, owner) => `desc ${n} ${owner}`,
  );
  vi.mocked(prDescription).mockImplementation((n, s) => `pr ${n} ${s}`);
  vi.mocked(prRefs).mockImplementation((body) =>
    (body.match(/#(\d+)/g) ?? []).map((m) => Number(m.slice(1))),
  );
}
