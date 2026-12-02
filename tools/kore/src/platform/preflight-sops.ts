import { isAgeRecipient, type Repository } from "../config/index.js";
import type { MissingPrerequisite } from "./preflight-message.js";

export function sopsProblems(repository: Repository): MissingPrerequisite[] {
  const name = repository.environment.name;
  const path = `infra/environments/${name}/secrets`;
  const recipients = repository.sopsRecipients;
  if (recipients === undefined || recipients.length === 0) {
    return [
      {
        name: "sops recipient",
        problem: `.sops.yaml has no creation rule for ${path} that names an age recipient`,
        fix: `add a creation rule for ${path}/ naming the ${name} age recipient to .sops.yaml`,
      },
    ];
  }
  const invalid = recipients.filter((recipient) => !isAgeRecipient(recipient));
  if (invalid.length === 0) {
    return [];
  }
  return [
    {
      name: "sops recipient",
      problem: `the creation rule for ${path} names ${invalid.length} recipient${invalid.length === 1 ? "" : "s"} that ${invalid.length === 1 ? "is" : "are"} not an age public key`,
      fix: `replace the placeholder with the ${name} age public key in the creation rule in .sops.yaml`,
    },
  ];
}
