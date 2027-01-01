import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      context.parentURL !== undefined &&
      specifier.startsWith(".") &&
      specifier.endsWith(".js")
    ) {
      const typescript = new URL(
        `${specifier.slice(0, -".js".length)}.ts`,
        context.parentURL,
      );
      if (existsSync(fileURLToPath(typescript))) {
        return nextResolve(typescript.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
