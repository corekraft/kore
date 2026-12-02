import { vi, type Mock } from "vitest";
import type { IdeaRecord, IdeaRepository } from "../idea/index.js";
import type { Clock, RunResult, Runner } from "../runtime/index.js";
import type { Outcome } from "./model.js";

export interface FakeRunner {
  run: Mock<Runner["run"]>;
}

export function fakeRunner(
  reply: (
    command: string,
    args: readonly string[],
  ) => Partial<RunResult> = () => ({}),
): FakeRunner {
  return {
    run: vi.fn<Runner["run"]>((command, args) =>
      Promise.resolve({
        stdout: "",
        stderr: "",
        code: 0,
        ...reply(command, args),
      }),
    ),
  };
}

export interface RepositoryMocks {
  get: Mock<IdeaRepository["get"]>;
  create: Mock<IdeaRepository["create"]>;
  source: Mock<IdeaRepository["source"]>;
  recordOutcome: Mock<IdeaRepository["recordOutcome"]>;
}

export function fakeRepository(): {
  repo: IdeaRepository;
  mocks: RepositoryMocks;
} {
  const mocks: RepositoryMocks = {
    get: vi.fn<IdeaRepository["get"]>(),
    create: vi.fn<IdeaRepository["create"]>(),
    source: vi.fn<IdeaRepository["source"]>(),
    recordOutcome: vi.fn<IdeaRepository["recordOutcome"]>(),
  };
  return { repo: mocks as unknown as IdeaRepository, mocks };
}

export function fakeClock(now = new Date("2026-11-14T08:30:00Z")): Clock {
  return {
    now: vi.fn<Clock["now"]>(() => now),
    sleep: vi.fn<Clock["sleep"]>(() => Promise.resolve()),
  };
}

export function ideaRecord(overrides: Partial<IdeaRecord> = {}): IdeaRecord {
  return {
    number: "0001",
    slug: "cache-the-probe-results",
    path: "docs/ideas/0001-cache-the-probe-results.md",
    title: "Cache the probe results",
    summary: "Probes repeat work the last run already did.",
    hypothesis: "Caching the probe results cuts up time.",
    expectedOutcome: "Up time falls below 30s.",
    measurement: "kore local up p50 before and after.",
    safetyPattern: "no-behaviour-change",
    date: "2026-11-01",
    issue: "https://github.com/corekraft/kore/issues/300",
    ...overrides,
  };
}

export function outcome(overrides: Partial<Outcome> = {}): Outcome {
  return {
    kind: "experiment",
    source: "comparison",
    result: "confirmed",
    evidence: "kore local up p50 41s before, 29s after",
    summary: "Up time fell from 41s to 29s.",
    ...overrides,
  };
}
