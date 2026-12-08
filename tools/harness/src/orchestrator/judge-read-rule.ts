export const judgeReadRule = (pr: number): string =>
  `Read each file of the pull request at its head, with \`node skills/bin/harness.mjs judge diff ${pr}\` or \`git show <head>:<path>\` (head is the PR's headRefOid), never from a checkout: the main checkout can be behind the head.`;
