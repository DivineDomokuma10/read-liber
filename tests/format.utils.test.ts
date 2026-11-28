import { describe, expect, test } from "bun:test";

import { formatLastOpened, formatReadingPosition } from "../src/utils/format.utils";

describe("formatReadingPosition", () => {
  test("clamps PDF page to at least 1", () => {
    expect(formatReadingPosition("pdf", 0, 0)).toBe("Page 1");
    expect(formatReadingPosition("pdf", -5, 0)).toBe("Page 1");
    expect(formatReadingPosition("pdf", Number.NaN, 0)).toBe("Page 1");
  });

  test("clamps text percent to 0-100", () => {
    expect(formatReadingPosition("md", 1, -10)).toBe("0%");
    expect(formatReadingPosition("txt", 1, 120)).toBe("100%");
    expect(formatReadingPosition("docx", 1, Number.NaN)).toBe("0%");
  });
});

describe("formatLastOpened", () => {
  const now = 1_700_000_000_000;

  test("formats minutes, hours, days, weeks, months", () => {
    expect(formatLastOpened(now - 2 * 60_000, now)).toBe("2 min ago");
    expect(formatLastOpened(now - 3 * 60 * 60_000, now)).toBe("3 h ago");
    expect(formatLastOpened(now - 4 * 24 * 60 * 60_000, now)).toBe("4 d ago");
    expect(formatLastOpened(now - 14 * 24 * 60 * 60_000, now)).toBe("2 wk ago");
    expect(formatLastOpened(now - 90 * 24 * 60 * 60_000, now)).toBe("3 mo ago");
  });
});
