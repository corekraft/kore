import { describe, expect, it } from "vitest";
import {
  ALERTS,
  baseTree,
  headTree,
  move,
  prover,
  type Tree,
} from "./identity-values.fixtures.js";

const MANAGED = "infra/environments/managed-example/environment.yaml";
const managedOverlay = {
  features: {},
  componentValues: { prometheus: [ALERTS] },
};
const managedText = JSON.stringify(managedOverlay);

describe("IdentityValuesSplit checks every committed overlay for a consumer of the moved file", () => {
  it("passes the managed-example overlay at the head to the consumer check", () => {
    const head: Tree = { ...headTree(), [MANAGED]: managedText };
    const { split, context, mocks } = prover({ head });
    split.proven(move, context);
    const overlays = mocks.layersOfOthers.mock.calls[0]?.[2];
    expect(overlays).toContainEqual(managedOverlay);
  });

  it("passes the managed-example overlay at the base to the consumer check", () => {
    const base: Tree = { ...baseTree(), [MANAGED]: managedText };
    const { split, context, mocks } = prover({ base });
    split.proven(move, context);
    const overlays = mocks.layersOfOthers.mock.calls[0]?.[2];
    expect(overlays).toContainEqual(managedOverlay);
  });
});
