import { describe, expect, test } from "bun:test";

import { sanitizeFilename } from "../src/utils/filename.utils";

describe("sanitizeFilename", () => {
  test("strips path segments and hostile characters", () => {
    expect(sanitizeFilename("../weird\\name?.pdf")).toBe("name_.pdf");
    expect(sanitizeFilename('report:final|v1?.txt')).toBe("report_final_v1_.txt");
  });

  test("falls back when name is empty or only dots/spaces", () => {
    expect(sanitizeFilename("")).toBe("document");
    expect(sanitizeFilename(" .. . ")).toBe("document");
  });

  test("keeps extension when truncating long names", () => {
    const long = `${"a".repeat(130)}.pdf`;
    const result = sanitizeFilename(long);
    expect(result.length).toBeLessThanOrEqual(120);
    expect(result.endsWith(".pdf")).toBe(true);
  });
});
