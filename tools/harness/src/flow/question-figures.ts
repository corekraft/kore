import type { LedgerEvent } from "../ledger/index.js";
import { advisorQuality, type AdvisorQuality } from "./advisor-quality.js";
import { evidenceAudit, type EvidenceAudit } from "./evidence-audit.js";
import {
  DEFAULT_QUESTION_DAYS,
  ownerQuestions,
  type OwnerQuestions,
} from "./owner-questions.js";
import { ownerRoutes, type OwnerRoutes } from "./owner-routes.js";
import { waitingOnPerson, type WaitingOnPerson } from "./owner-wait.js";
import type { Span } from "./scope.js";

export interface QuestionFigures {
  ownerQuestions: OwnerQuestions;
  advisorQuality: AdvisorQuality;
  ownerRoutes: OwnerRoutes;
  waitingOnPerson: WaitingOnPerson;
  evidenceAudit: EvidenceAudit;
}

export function questionFigures(
  events: LedgerEvent[],
  window: Span,
  asOf: Date,
): QuestionFigures {
  return {
    ownerQuestions: ownerQuestions(events, window, {
      trailingDays: DEFAULT_QUESTION_DAYS,
      asOf,
    }),
    advisorQuality: advisorQuality(events, window),
    ownerRoutes: ownerRoutes(events, window),
    waitingOnPerson: waitingOnPerson(events, window, asOf),
    evidenceAudit: evidenceAudit(events, window),
  };
}
