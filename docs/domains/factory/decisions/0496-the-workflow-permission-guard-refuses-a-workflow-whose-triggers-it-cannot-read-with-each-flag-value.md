---
status: accepted
summary: The guard reads each workflow with the real YAML parser and refuses what it cannot read whole, a push key beyond the allowed set in the three image callers, and a coarse job permissions text in `release.yaml`. The flag workflow-permissions-unreadable-on keeps only the stricter check of the written form.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0496: The workflow permission guard refuses a workflow whose triggers it cannot read, with each flag value

Source: [`docs/ideas/0205-signer-guard-refuses-unreadable-on.md`](../../../ideas/0205-signer-guard-refuses-unreadable-on.md)

Refines: [The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on](../../../ideas/0205-signer-guard-refuses-unreadable-on.md), [Managed platform images from the mirror](../../images/decisions/0044-managed-platform-images-from-the-mirror.md) and [Two named caller files each sign with one images job at a full commit](../../images/decisions/0352-two-named-caller-files-sign-with-one-images-job-each.md). Its sentence 'behind workflow-permissions-unreadable-on' holds no longer for a value that the YAML parser cannot give. The push-key refusal adds `images.yml` to the rule of the two named caller files and changes a verdict on `images.yml` that [Two named caller files each sign with one images job at a full commit](../../images/decisions/0352-two-named-caller-files-sign-with-one-images-job-each.md) says does not change. The release permission refusal narrows the forms of job `permissions` that the signer guard accepts for `release.yaml`, whose write scopes [Managed platform images from the mirror](../../images/decisions/0044-managed-platform-images-from-the-mirror.md) allows.

## Context

- [The signer guard refuses an on: value it cannot read whole, behind workflow-permissions-unreadable-on](../../../ideas/0205-signer-guard-refuses-unreadable-on.md) put the refusal of an unreadable `on:` behind the flag `workflow-permissions-unreadable-on`. The flag is on in kore-local, its live run is confirmed, and the guard reads only the local value.
- The guard now reads the parsed YAML. When `on:` is missing or null, or a list in it holds an entry that is no name, the guard has no trigger list. Each later trigger check then has nothing to look at, so a pass would say nothing.
- The guard refuses a merge key `<<` in the document, a `%` directive, a hidden character that can act as a line break or hide, and a parse fault or warning. One of these refusals ends the check of that workflow.
- On `images.yml`, `agent-runtime-images.yml` and `lanes-images.yml`, a `push` key such as `tags`, `tags-ignore` or `branches-ignore` lets a run that is not a push to main reach the signing job.
- In `release.yaml`, a job `permissions` that is a text other than `read-all`, such as `write-all` or an expression, hides which scopes write.
- An explicit tag such as `!!set` can leave an empty trigger list. A self-referring alias overflows the stack.

## Decision

1. No trigger list from the parser = refusal, with the flag on or off.
2. The flag gates only the check of the written form: an `on:` value that the parser reads, but that stands in a form the line check does not accept.
3. The guard reads each workflow with the real YAML parser. It refuses a parse fault or a warning, and names the file and the line. It refuses a merge key `<<` in the document, a `%` directive, and a hidden line break or control character. It never judges a partial document: one of these refusals ends the check of that workflow.
4. On `images.yml`, `agent-runtime-images.yml` and `lanes-images.yml`, the `push` block may hold only `branches`, `paths` and `paths-ignore`. The guard refuses `tags`, `tags-ignore`, `branches-ignore` and each other key there, naming the file and the key.
5. In `release.yaml`, the guard refuses a job whose `permissions` is a text other than `read-all`, such as `write-all` or an expression. It names the job and the text. Then the guard can read which scopes write.
6. The flag goes to true by default or is removed by its own later change, not here.
7. The guard refuses each explicit YAML tag, such as `!!str` or `!!set`, in any part of a workflow. The refusal names the file, the line and the fix `write it without the tag`. It refuses each alias that refers to its own anchor, and names the file and the line.

## Accepted forms

- A workflow `on:` value is accepted as a bare name, a one-line flow list of bare names, or a block mapping with one trigger per key.
- In `release.yaml`, a job `permissions` text is accepted only as `read-all`; a map of named scopes is read scope by scope.
- In `images.yml`, `agent-runtime-images.yml` and `lanes-images.yml`, the `push` block holds only `branches`, `paths` and `paths-ignore`, with `branches: [main]`.

## Consequences

- With the flag off, a workflow with a missing or null `on:`, or a list with an entry that is no name, passed before and is refused now.
- With the flag on, a missing `on:` and an `on:` with nothing after it passed before too, and are refused now.
- The parser, push-key and `release.yaml` permission refusals change verdicts for a workflow with a parse fault or warning, a merge key `<<`, a `%` directive, a hidden character, or a coarse job `permissions` text in `release.yaml`, and for `images.yml` with a refused push key.
- The guard also refuses an explicit YAML tag, such as `!!str`, in any part of a workflow, and an alias that refers to its own anchor. Each refusal names the file and the line, and a tag refusal says to write the value without the tag. A workflow with neither that passed before passes as before.
- The 23 workflow files of the repository pass with both flag values, as before.
- Way back: revert the change.
