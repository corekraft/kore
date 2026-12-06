import { expect, test } from "vitest";
import { refuseGate } from "./backup-gates.js";
import { NotBuiltError } from "./backup-records.js";

test("the destroy gate refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => refuseGate("destroy")).toThrow(NotBuiltError);
  expect(() => refuseGate("destroy")).toThrow(
    "kore platform destroy is not built yet: it is gated by the flag database-backups and built by #1654",
  );
});

test("the rollout gate refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => refuseGate("rollout")).toThrow(NotBuiltError);
  expect(() => refuseGate("rollout")).toThrow(
    "gated by the flag database-backups and built by #1655",
  );
});

test("the up --recover gate refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => refuseGate("recover")).toThrow(NotBuiltError);
  expect(() => refuseGate("recover")).toThrow(
    "kore platform up --recover is not built yet: it is gated by the flag database-backups and built by #1662",
  );
});
