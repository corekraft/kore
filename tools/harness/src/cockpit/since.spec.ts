import { describe, expect, it, vi } from "vitest";
import { sinceDate, type GitLog } from "./since.js";

function gitAnswering(date: string | null) {
  const newestChangeDate = vi.fn(() => date);
  const git: GitLog = { newestChangeDate };
  return { git, newestChangeDate };
}

describe("sinceDate", () => {
  it("gives the commit date of the change that turned the flag on", () => {
    const { git } = gitAnswering("2026-04-10T09:00:00Z");

    expect(sinceDate("app-delivery", "nonprod", git)).toBe(
      "2026-04-10T09:00:00Z",
    );
  });

  it("looks up the flag line in the environment file of that flag", () => {
    const { git, newestChangeDate } = gitAnswering(null);

    sinceDate("app-delivery", "nonprod", git);

    expect(newestChangeDate).toHaveBeenCalledWith(
      "infra/environments/nonprod/environment.yaml",
      '"app-delivery": true',
    );
  });

  it("gives null for a flag that no commit turned on", () => {
    const { git } = gitAnswering(null);

    expect(sinceDate("app-delivery", "nonprod", git)).toBeNull();
  });
});
