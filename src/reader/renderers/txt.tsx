import { useCallback, useMemo } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import type { RendererProps } from "./types";
import { usePlainText } from "./common/usePlainText";
import { ReadingScroll } from "./common/ReadingScroll";
import { useScaledReaderStyles } from "./common/styleScaling";

/**
 * TXT strategy — progress model: `percent` (scroll position), page pinned
 * to 1. Paragraph blocks instead of one giant <Text> so large files never
 * stall layout on a single node.
 */
export function TxtRenderer({
  uri,
  restore,
  onPositionChange,
  onTap,
  onScrollStart,
  fontSizeScale,
}: RendererProps) {
  const state = usePlainText(uri, "txt");
  const ready = state.status === "ready";
  const styles = useScaledReaderStyles(fontSizeScale ?? 1);

  const paragraphs = useMemo(() => {
    if (state.status !== "ready") {
      return [];
    }
    return state.text
      .split(/\n[ \t]*\n+/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);
  }, [state]);

  const renderParagraph = useCallback(
    ({ item }: { item: string }) => <Text style={styles.paragraph}>{item}</Text>,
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
      data={paragraphs}
      renderItem={renderParagraph}
      statusContent={statusContent}
      contentVersion={fontSizeScale ?? 1}
    />
  );
}
