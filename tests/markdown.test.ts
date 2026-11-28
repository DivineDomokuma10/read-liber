import { describe, expect, test } from "bun:test";

import { parseMarkdown } from "../src/reader/renderers/common/markdown";

describe("markdown parser", () => {
  test("parses headings, paragraphs, lists, quote, rule, and code fence", () => {
    const blocks = parseMarkdown(
      "# Title\n\nParagraph text\n\n- item 1\n  - nested\n\n> quoted\n\n---\n\n```ts\nconst x = 1;\n```",
    );

    expect(blocks[0]).toMatchObject({ kind: "heading", level: 1 });
    expect(blocks[1]).toMatchObject({ kind: "paragraph" });
    expect(blocks[2]).toMatchObject({ kind: "listItem", ordered: false, indent: 0 });
    expect(blocks[3]).toMatchObject({ kind: "listItem", ordered: false, indent: 1 });
    expect(blocks[4]).toMatchObject({ kind: "quote" });
    expect(blocks[5]).toMatchObject({ kind: "rule" });
    expect(blocks[6]).toMatchObject({
      kind: "code",
      lang: "ts",
      text: "const x = 1;",
    });
  });

  test("parses inline emphasis, strong, code, and links", () => {
    const blocks = parseMarkdown("A *em* **strong** `code` [link](https://example.com)");
    expect(blocks[0]?.kind).toBe("paragraph");
    if (blocks[0]?.kind === "paragraph") {
      expect(blocks[0].spans).toEqual([
        { type: "text", text: "A " },
        { type: "em", text: "em" },
        { type: "text", text: " " },
        { type: "strong", text: "strong" },
        { type: "text", text: " " },
        { type: "code", text: "code" },
        { type: "text", text: " " },
        { type: "link", text: "link", href: "https://example.com" },
      ]);
    }
  });

  test("malformed/unterminated constructs degrade safely", () => {
    const blocks = parseMarkdown("Just *not closed\n\n```\ncode without end");
    expect(blocks[0]).toMatchObject({ kind: "paragraph" });
    if (blocks[0]?.kind === "paragraph") {
      expect(blocks[0].spans[0]).toEqual({ type: "text", text: "Just *not closed" });
    }
    expect(blocks[1]).toMatchObject({ kind: "code", text: "code without end" });
  });
});
