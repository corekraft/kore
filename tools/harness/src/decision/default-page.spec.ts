import { beforeEach, expect, it, vi } from "vitest";
import { editLabels } from "./answer-hold-apply.js";
import { decideDefault } from "./default-rule.js";
import { defaultDecisions } from "./default.js";
import {
  decision,
  env,
  ledgerHolding,
  resetCollaborators,
  runnerWith,
  target,
} from "./default-support.js";

vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../queue/index.js")>()),
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./default-rule.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./default-rule.js")>()),
  decideDefault: vi.fn(),
}));
vi.mock("./default-comment.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./default-comment.js")>()),
  renderDefaultComment: vi.fn(),
  isPostedDefault: vi.fn(),
}));
vi.mock("./answer-hold-apply.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-hold-apply.js")>()),
  editLabels: vi.fn(),
}));

const ACTING = {
  defaultOn: true as const,
  twoWayOn: true,
  env,
};
const ONE_WAY = { outcome: "one-way" as const, reasons: ["needs the owner"] };

beforeEach(() => {
  resetCollaborators();
  vi.mocked(decideDefault).mockReturnValue(ONE_WAY);
});

it("marks a one-way result as labelled once its one-way-wait label is added", async () => {
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    ACTING,
    [decision()],
  );

  expect(editLabels).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    5,
    ["decision:one-way-wait"],
    [],
  );
  expect(results).toEqual([
    {
      issue: 5,
      action: "one-way",
      reasons: ["needs the owner"],
      labelled: true,
    },
  ]);
});

it("does not mark an unlabelled one-way result, since it gets no hold label", async () => {
  vi.mocked(decideDefault).mockReturnValue({ ...ONE_WAY, unlabelled: true });
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    ACTING,
    [decision()],
  );

  expect(editLabels).not.toHaveBeenCalled();
  expect(results[0]).not.toHaveProperty("labelled");
});

it("does not mark a one-way result whose label could not be added, and reports the error", async () => {
  vi.mocked(editLabels).mockResolvedValue("gh issue edit failed" as never);
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    ACTING,
    [decision()],
  );

  expect(results[0]).not.toHaveProperty("labelled");
  expect(results[0]).toHaveProperty("error");
});

it("never marks a one-way result in audit, where nothing is handed over", async () => {
  const results = await defaultDecisions(
    { runner: runnerWith(), target, ledger: ledgerHolding(false) },
    {
      defaultOn: false,
      off: "decision-default-on-silence",
      twoWayOn: false,
      env,
    },
    [decision()],
  );

  expect(results[0]).not.toHaveProperty("labelled");
});
