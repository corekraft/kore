import { describe, expect, it, vi } from "vitest";
import { sessionCommands } from "../session/index.js";
import { precheckHelp } from "./judge-commands.js";
import { queueMergeHelp } from "./queue-merge-help.js";
import { runHelp } from "./review-commands.js";
import { sendBackHelp } from "./judge-send-back-commands.js";

const PRECHECK =
  "With marker-known-authors on, only a verdict from a trusted account counts, a left-out verdict is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field; with it off, a verdict from any author counts.";
const QUEUE =
  "With the local overlay's marker-known-authors flag on, a light pull request's failed verdict counts only from a trusted account; a left-out verdict is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field.";
const SEND_BACK =
  "With the local overlay's marker-known-authors flag on, an earlier send-back comment on the head counts only from a trusted account; a left-out send-back is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field.";
const REVIEW_RUN =
  "With the local overlay's marker-known-authors and review-delta flags on, for a pull request given by number, an earlier verdict or send-back counts only from a trusted account; a left-out line is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field.";
const SPAWN =
  "For the judge role with --pr on a conflicting pull request, with the local overlay's marker-known-authors flag on, a send-back comment counts only from a trusted account; a left-out send-back is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field.";

describe("the trust sentence of each changed command says what its code reads", () => {
  it("states the precheck's rule for a light pull request", () => {
    expect(precheckHelp.purpose).toContain(PRECHECK);
  });

  it("states the queue merge's rule for a light pull request's failed verdict", () => {
    expect(queueMergeHelp.purpose).toContain(QUEUE);
  });

  it("states the send-back's rule for the earlier send-back comment", () => {
    expect(sendBackHelp.purpose).toContain(SEND_BACK);
  });

  it("states the review run's rule with review-delta on, for a pull request by number", () => {
    expect(runHelp.purpose).toContain(REVIEW_RUN);
  });

  it("states the spawn's rule for the judge role on a conflicting pull request", () => {
    const spawn = sessionCommands(vi.fn())["spawn"];
    expect(spawn?.help.purpose).toContain(SPAWN);
  });
});
