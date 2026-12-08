import { analyze, isUnitSpec } from "./analyze.mjs";
import { modules } from "./modules.mjs";

const rule = {
  meta: {
    type: "problem",
    docs: {
      description: "a unit spec mocks each dependency that has behaviour",
    },
    schema: [],
  },
  create(context) {
    const { filename } = context;
    if (!isUnitSpec(filename)) {
      return {};
    }
    return {
      Program() {
        const program = modules.parse(filename);
        for (const { key, detail, node } of analyze(
          modules,
          filename,
          program,
        )) {
          const { start, end } = node;
          context.report({
            node: { type: node.type, start, end, range: [start, end] },
            message: `${key}: ${detail}`,
          });
        }
      },
    };
  },
};

export default {
  meta: { name: "kore" },
  rules: { "unit-spec-mock": rule },
};
