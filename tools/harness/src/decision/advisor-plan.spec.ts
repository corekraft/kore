import { expect, it } from "vitest";
import { advisorStep, type AdvisorCase } from "./advisor-plan.js";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-6";
const OPUS = "claude-opus-5-5";

const given = (overrides: Partial<AdvisorCase> = {}): AdvisorCase => ({
  needsChallengers: true,
  authorModel: HAIKU,
  verdictModels: [],
  spent: false,
  ...overrides,
});

it("starts the advisor at once for a brief that needs no second challenger", () => {
  expect(advisorStep(given({ needsChallengers: false }))).toEqual({
    kind: "advisor",
  });
});

it.each([
  { authorModel: HAIKU, verdictModels: [], model: SONNET },
  { authorModel: SONNET, verdictModels: [], model: HAIKU },
  { authorModel: OPUS, verdictModels: [SONNET], model: HAIKU },
  { authorModel: OPUS, verdictModels: [], model: SONNET },
])(
  "starts a challenger on $model, never Opus while a cheaper model is free (author $authorModel, verdicts $verdictModels)",
  ({ authorModel, verdictModels, model }) => {
    expect(advisorStep(given({ authorModel, verdictModels }))).toEqual({
      kind: "challenger",
      model,
    });
  },
);

it.each([
  [HAIKU, SONNET],
  [SONNET, HAIKU],
])(
  "starts the second challenger on Opus when the author uses %s and the first challenger %s",
  (authorModel, first) => {
    expect(advisorStep(given({ authorModel, verdictModels: [first] }))).toEqual(
      { kind: "challenger", model: OPUS },
    );
  },
);

it("does not count two verdicts from one model as two challengers", () => {
  expect(
    advisorStep(given({ authorModel: OPUS, verdictModels: [SONNET, SONNET] })),
  ).toEqual({ kind: "challenger", model: HAIKU });
});

it("never starts a Sonnet 5.6 challenger on a brief that Sonnet 5.5 wrote", () => {
  expect(
    advisorStep(given({ authorModel: "claude-sonnet-5-5", verdictModels: [] })),
  ).toEqual({ kind: "challenger", model: HAIKU });
});

it("counts a Sonnet 5.5 verdict and a Sonnet 5.6 verdict as one challenger family", () => {
  expect(
    advisorStep(
      given({
        authorModel: HAIKU,
        verdictModels: ["claude-sonnet-5-5", SONNET],
      }),
    ),
  ).toEqual({ kind: "challenger", model: OPUS });
});

it("starts the advisor after verdicts from two different models", () => {
  expect(advisorStep(given({ verdictModels: [SONNET, OPUS] }))).toEqual({
    kind: "advisor",
  });
});

it("starts the advisor and no challenger when the challenger rounds are spent", () => {
  expect(advisorStep(given({ spent: true }))).toEqual({ kind: "advisor" });
});

it("hands the brief over when its author's model is unknown, because no challenger can post on it", () => {
  expect(advisorStep(given({ authorModel: undefined }))).toEqual({
    kind: "hand-over",
    reason:
      "the brief does not name the model that wrote it, so no challenger can post a verdict on it",
  });
});
