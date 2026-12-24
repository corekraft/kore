import {
  checkedFactoryRecordOf,
  factoryDryRunOf,
  type FactoryCheckInput,
} from "./factory-publish.js";
import { withNotices } from "./held-titles.js";
import { dispatchedOf, FACTORY_POST, type PostInput } from "./lane-post.js";
import type { Outcome } from "./publish.js";

export type FactoryPublishInput = FactoryCheckInput &
  PostInput & { dryRun: boolean };

export async function factoryPublishOf(
  input: FactoryPublishInput,
): Promise<Outcome> {
  if (input.dryRun) {
    return factoryDryRunOf(input);
  }
  const checked = await checkedFactoryRecordOf(input);
  if (!checked.ok) {
    return checked;
  }
  const sent = await dispatchedOf(input, checked.record, FACTORY_POST);
  return withNotices(sent, checked.notices);
}
