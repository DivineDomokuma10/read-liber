import { ReactNode } from "react";
import { Text } from "react-native";

import type { InlineSpan } from "./markdown";
import type { ReaderStyle } from "@/styles";

type InlineTextProps = {
  spans: InlineSpan[];
  /** Scaled style sheet variant owned by the parent Markdown renderer. */
  styles: ReaderStyle;
};

/**
 * Renders parsed inline spans as nested <Text>, preserving nesting as RN
 * requires for mixed styling (bold/italic/code/link inside one line).
 */
export function InlineText({ spans, styles }: InlineTextProps): ReactNode {
  return spans.map((span, index) => {
    switch (span.type) {
      case "strong":
        return (
          <Text key={index} style={styles.spanStrong}>
            {span.text}
          </Text>
        );
      case "em":
        return (
          <Text key={index} style={styles.spanEm}>
            {span.text}
          </Text>
        );
      case "code":
        return (
          <Text key={index} style={styles.spanCode}>
            {span.text}
          </Text>
        );
      case "link":
        // Render as plain text in V1: links are not opened, so avoid implying
        // interactivity. The label remains readable.
        return span.text;
      default:
        return span.text;
    }
  });
}
