import { expect, test } from "vitest";
import type { Answer } from "./attach.js";
import { deployDecision } from "./deploy-decision.js";

const accepted: Answer = { kind: "accepted" };

const refused: Answer = {
  kind: "refused",
  reason: "The flag service has no caller row for orders.",
  nextStep: "Add the caller row, then deploy again.",
};

const otherRefused: Answer = {
  kind: "refused",
  reason: "The queue service has no topic for orders.",
  nextStep: "Add the topic, then deploy again.",
};

const unreachable: Answer = {
  kind: "unreachable",
  cause: "The flag service did not answer.",
  nextStep: "Deploy again when the flag service is up.",
};

test("stops with the reason and next step when one product refuses", () => {
  expect(deployDecision([accepted, refused, accepted])).toEqual({
    kind: "stop",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });
});

test("proceeds when one product is unreachable and the rest accept", () => {
  expect(deployDecision([accepted, unreachable, accepted])).toEqual({
    kind: "proceed",
  });
});

test("a refused answer beats an unreachable answer", () => {
  expect(deployDecision([unreachable, refused, accepted])).toEqual({
    kind: "stop",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });
});

test("gives the reason of the first refused answer when several refuse", () => {
  expect(deployDecision([otherRefused, refused])).toEqual({
    kind: "stop",
    reason: "The queue service has no topic for orders.",
    nextStep: "Add the topic, then deploy again.",
  });
});

test("proceeds when every product accepts", () => {
  expect(deployDecision([accepted, accepted])).toEqual({ kind: "proceed" });
});
