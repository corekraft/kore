import type { BriefResult } from "./brief.js";
import type { Carried } from "./verdict-carry.js";

export interface OwnerComment {
  readonly body: string;
  readonly at: string;
  readonly issue: number;
}

export interface DefaultInput {
  readonly issue: number;
  readonly now: string;
  readonly postedAt: string;
  readonly body: string;
  readonly brief: BriefResult | undefined;
  readonly paused: boolean;
  readonly comments: readonly OwnerComment[];
  readonly matched: string | undefined;
  readonly reserved: readonly string[];
  readonly verdicts: readonly string[];
  readonly author: string;
  readonly twoWayOn: boolean;
  readonly charterOn?: boolean;
  readonly unreadableOn?: boolean;
  readonly noDefaultAdvisorOn?: boolean;
  readonly doubtOn?: boolean;
  readonly moneyScreenOn?: boolean;
  readonly zeroCostOn?: boolean;
  readonly moneyOnlyOn?: boolean;
  readonly oneWayWait?: boolean;
  readonly carried?: Carried | undefined;
}

export type DefaultOutcome =
  | {
      readonly outcome: "default";
      readonly option: string;
      readonly reasons: readonly string[];
    }
  | { readonly outcome: "wait"; readonly reasons: readonly string[] }
  | { readonly outcome: "advisor"; readonly reasons: readonly string[] }
  | {
      readonly outcome: "advisor-challenger";
      readonly reasons: readonly string[];
      readonly avoidModels: readonly string[];
    }
  | {
      readonly outcome: "one-way";
      readonly reasons: readonly string[];
      readonly unlabelled?: true;
      readonly money?: true;
    };
