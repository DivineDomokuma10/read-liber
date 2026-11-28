import { describe, expect, test } from "bun:test";

import { filterDocumentsByName, normalizeLibraryQuery } from "../src/utils/library.utils";

describe("library search utils", () => {
  test("normalizes query by trimming and lowercasing", () => {
    expect(normalizeLibraryQuery("  RePorT  ")).toBe("report");
  });

  test("filters by filename case-insensitively and preserves order", () => {
    const docs = [{ name: "Alpha.pdf" }, { name: "beta.TXT" }, { name: "Gamma Report.md" }];
    expect(filterDocumentsByName(docs, "report").map((d) => d.name)).toEqual([
      "Gamma Report.md",
    ]);
    expect(filterDocumentsByName(docs, "a").map((d) => d.name)).toEqual([
      "Alpha.pdf",
      "beta.TXT",
      "Gamma Report.md",
    ]);
  });

  test("empty query returns a shallow copy", () => {
    const docs = [{ name: "A" }];
    const result = filterDocumentsByName(docs, "  ");
    expect(result).toEqual(docs);
    expect(result).not.toBe(docs);
  });
});
