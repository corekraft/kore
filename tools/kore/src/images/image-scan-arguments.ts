export class ArgumentError extends Error {}

export interface ImageScanArguments {
  targets: { name: string; reference: string }[];
  outDir: string;
  reportFile: string | undefined;
}

export function parseArguments(argv: string[]): ImageScanArguments {
  const targets: { name: string; reference: string }[] = [];
  let outDir: string | undefined;
  let reportFile: string | undefined;
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1] ?? "";
    if (flag === "--target") {
      const [name, ...reference] = value.split("=");
      if (!name || reference.length === 0) {
        throw new ArgumentError(
          `--target takes name=reference, got "${value}". Write it as --target reference=ghcr.io/corekraft/kore/reference:v1.2.3.`,
        );
      }
      targets.push({ name, reference: reference.join("=") });
    } else if (flag === "--out") {
      outDir = value;
    } else if (flag === "--report") {
      reportFile = value;
    } else {
      throw new ArgumentError(
        `No flag named ${flag}. Pass --target name=reference and --out dir, and --report file for a private run.`,
      );
    }
  }
  if (targets.length === 0 || !outDir) {
    throw new ArgumentError(
      "The image scan needs at least one --target and an --out directory. Pass both, then run it again.",
    );
  }
  return { targets, outDir, reportFile };
}
