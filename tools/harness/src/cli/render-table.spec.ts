import { describe, expect, it } from "vitest";
import { renderTableOf } from "./render-table.js";

describe("the render table renders the migration job on, so an edit of its template is compared", () => {
  it("puts the migration arguments in the workload of every render", () => {
    const table = renderTableOf();
    expect(table.workload).toEqual(
      expect.arrayContaining(["migration.enabled=true"]),
    );
  });

  it("renders each gateway shape with the migration arguments on", () => {
    const table = renderTableOf();
    for (const gateway of table.gateways) {
      expect([...table.workload, ...gateway]).toContain(
        "migration.enabled=true",
      );
    }
  });

  it("compares every tagged toggle of the identity fixtures, by its flag name", () => {
    const flags = renderTableOf().toggles.map(({ flag }) => flag);
    expect(flags).toEqual([
      "golden-path-signin",
      "golden-path-safety-defaults",
      "autoscaling-defaults",
      "golden-path-service-identity",
    ]);
  });
});
