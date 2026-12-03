declare const deps: { cwd: string };

// ruleid: kore-harness-process-cwd
const launchedIn = process.cwd();
// ruleid: kore-harness-process-cwd
console.log(`${process.cwd()}/infra/plans`);
// ok: kore-harness-process-cwd
const injected = deps.cwd;
// ok: kore-harness-process-cwd
const cwdName = "process.cwd";

export { launchedIn, injected, cwdName };
