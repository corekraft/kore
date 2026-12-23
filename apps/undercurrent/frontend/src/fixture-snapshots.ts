import type { Snapshot } from './verdict';
import allWell from './fixtures/all-well.json';
import prodDown from './fixtures/prod-down.json';
import answerPlanUndercurrent from './fixtures/answer-plan-undercurrent.json';
import products from './fixtures/products.json';

export const ALL_WELL = allWell as Snapshot;
export const PROD_DOWN = prodDown as Snapshot;
export const PRODUCTS = products as Snapshot;

export const ANSWER_PLAN_UNDERCURRENT = answerPlanUndercurrent as Snapshot;
