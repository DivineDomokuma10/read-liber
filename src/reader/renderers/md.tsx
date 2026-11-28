import { useCallback, useMemo } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import type { ReaderStyle } from "@/styles";
import type { RendererProps } from "./types";
import type { MdBlock } from "./common/markdown";
import { parseMarkdown } from "./common/markdown";
import { InlineText } from "./common/InlineText";
import { usePlainText } from "./common/usePlainText";
import { ReadingScroll } from "./common/ReadingScroll";
import { useScaledReaderStyles } from "./common/styleScaling";

type HeadingStyleKey = "mdH1" | "mdH2" | "mdH3" | "mdH4" | "mdH5" | "mdH6";

const HEADING_STYLE: Record<number, HeadingStyleKey> = {
  1: "mdH1",
  2: "mdH2",
  3: "mdH3",
  4: "mdH4",
  5: "mdH5",
  6: "mdH6",
};

function renderBlock(
  block: MdBlock,
  styles: ReaderStyle,
) {
  switch (block.kind) {
    case "heading": {
      const styleKey = HEADING_STYLE[block.level];

      return styleKey ? (
        <Text style={styles[styleKey]}>
          <InlineText spans={block.spans} styles={styles} />
        </Text>
      ) : null;
    }
    case "paragraph":
      return (
        <Text style={styles.paragraph}>
          <InlineText spans={block.spans} styles={styles} />
        </Text>
      );
    case "listItem":
      return (
        <View
          style={[
            styles.mdListRow,
            block.indent > 0 && { paddingLeft: block.indent * 16 },
          ]}
        >
          <Text style={styles.mdListMarker}>{block.label}</Text>
          <Text style={styles.mdListItemText}>
            <InlineText spans={block.spans} styles={styles} />
          </Text>
        </View>
      );
    case "code":
      return (
        <Text style={styles.mdCodeBlock}>
          {block.text}
          {"\n"}
        </Text>
      );
    case "quote":
      return (
        <Text style={styles.mdQuote}>
          <InlineText spans={block.spans} styles={styles} />
        </Text>
      );
    case "rule":
      return <View style={styles.mdRule} />;
  }
}

/**
 * MD strategy — same progress model as TXT (scroll percent), same text
 * loader, but a real Markdown block structure instead of raw paragraphs.
 * Indented lists become flat rows with a fixed indent step; nested
 * constructs like tables and images render as literal text (spec:23 scope).
 */
export function MdRenderer({
  uri,
  restore,
  onPositionChange,
  onTap,
  onScrollStart,
  fontSizeScale,
}: RendererProps) {
  const state = usePlainText(uri, "md");
  const ready = state.status === "ready";
  const styles = useScaledReaderStyles(fontSizeScale ?? 1);

  const blocks = useMemo(
    () => (ready ? parseMarkdown(state.text) : []),
    [ready, state],
  );

  const renderMarkdownBlock = useCallback(
    ({ item }: { item: MdBlock }) => <View>{renderBlock(item, styles)}</View>,
    [styles],
  );

  const statusContent =
    state.status === "loading" ? (
      <View style={styles.body}>
        <ActivityIndicator />
      </View>
    ) : state.status === "empty" ? (
      <View style={styles.body}>
        <Text style={styles.stateTitle}>Empty document</Text>
        <Text style={styles.stateMessage}>This file contains no text.</Text>
      </View>
    ) : state.status === "error" ? (
      <View style={styles.body}>
        <Text style={styles.stateTitle}>Couldn’t open file</Text>
        <Text style={styles.stateMessage}>{state.message}</Text>
      </View>
    ) : null;

  return (
    <ReadingScroll
      restore={restore}
      onPositionChange={onPositionChange}
      onTap={onTap}
      onScrollStart={onScrollStart}
      ready={ready}
      data={blocks}
      renderItem={renderMarkdownBlock}
      statusContent={statusContent}
      contentVersion={fontSizeScale ?? 1}
    />
  );
}
