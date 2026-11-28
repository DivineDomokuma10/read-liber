import { describe, expect, test } from "bun:test";

import { formatLastOpened, formatReadingPosition } from "../src/utils/format.utils";

describe("smoke: pure utility harness", () => {
  test("formatReadingPosition formats PDF pages and text percentages", () => {
    expect(formatReadingPosition("pdf", 12, 0)).toBe("Page 12");
    expect(formatReadingPosition("txt", 1, 37.4)).toBe("37%");
  });

  test("formatLastOpened returns deterministic relative time", () => {
    const now = 1_700_000_000_000;
    expect(formatLastOpened(now - 2 * 60_000, now)).toBe("2 min ago");
  });
});
