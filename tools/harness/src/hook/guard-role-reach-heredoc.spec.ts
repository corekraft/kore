import { describe, expect, it } from "vitest";
import { withoutDataHeredocs } from "./guard-role-reach.js";

describe("withoutDataHeredocs: a heredoc that goes to a file is not data", () => {
  it("keeps the body when the heredoc goes to a file", () => {
    for (const first of [
      "cat <<'EOF' > out.sh",
      "cat > out.sh <<'EOF'",
      "cat >> out.sh <<'EOF'",
      "cat <<'EOF' 1> out.sh",
      "cat <<'EOF' &> out.sh",
      "tee out.sh <<'EOF'",
      "tee -a out.sh <<'EOF'",
      "cat <<'EOF' | tee out.sh",
    ]) {
      const command = `${first}\ntouch /Users/jun/y\nEOF`;

      expect(withoutDataHeredocs(command)).toBe(command);
    }
  });

  it("drops a regex literal from a body that goes to a file, and keeps the other words", () => {
    expect(
      withoutDataHeredocs(
        "cat >> a.ts <<'EOF'\nargs.some((arg) => /serviceListenerSets/.test(arg));\ntouch /Users/jun/y\nEOF",
      ),
    ).toBe(
      "cat >> a.ts <<'EOF'\nargs.some((arg) =>  .test(arg));\ntouch /Users/jun/y\nEOF",
    );
  });
});
