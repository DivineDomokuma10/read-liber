import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactElement,
} from "react";
import {
  FlatList,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  View,
} from "react-native";

import type { ReaderPosition } from "../types";
import { makeReaderStyle } from "@/styles";
import { useStyles } from "@/theme/useTheme";

const TAP_MAX_DISTANCE = 12;
const TAP_MAX_DURATION_MS = 500;
const indexKeyExtractor = (_item: unknown, index: number) => String(index);

type ReadingScrollProps<Item> = {
  restore: ReaderPosition;
  onPositionChange: (page: number, percent: number) => void;
  /** Fired only for user-initiated drag/fling navigation. */
  onScrollStart?: () => void;
  /** Fired for a single, stationary tap on the reading content. */
  onTap?: () => void;
  /** True once the strategy has real document blocks to display. */
  ready: boolean;
  data: readonly Item[];
  renderItem: ListRenderItem<Item>;
  keyExtractor?: (item: Item, index: number) => string;
  statusContent?: ReactElement | null;
  headerContent?: ReactElement | null;
  /** Changes whenever typography alters item measurements. */
  contentVersion?: string | number;
};

type ScrollMetrics = {
  viewportHeight: number;
  contentHeight: number;
  offset: number;
  restored: boolean;
};

/**
 * Virtualized scroll shell shared by TXT, Markdown, and DOCX.
 *
 * A plain ScrollView keeps every document block mounted, so changing one text
 * style forces an entire long document through JS reconciliation and native
 * layout. FlatList bounds that work to the visible window. Progress remains a
 * document-wide percentage, and typography changes re-anchor that percentage
 * after the new content height is measured.
 */
export function ReadingScroll<Item>({
  restore,
  onPositionChange,
  onScrollStart,
  onTap,
  ready,
  data,
  renderItem,
  keyExtractor,
  statusContent,
  headerContent,
  contentVersion = 0,
}: ReadingScrollProps<Item>): ReactElement {
  const styles = useStyles(makeReaderStyle);
  const listRef = useRef<FlatList<Item> | null>(null);
  const metrics = useRef<ScrollMetrics>({
    viewportHeight: 0,
    contentHeight: 0,
    offset: 0,
    restored: false,
  });
  const restorePercent = useRef(restore.percent);
  const previousContentVersion = useRef(contentVersion);
  const pendingScalePercent = useRef<number | null>(null);
  const touch = useRef({
    x: 0,
    y: 0,
    startedAt: 0,
    scrolled: false,
    valid: false,
  });
  const contentContainerStyle = useMemo(
    () => [styles.contentPadding, !ready && styles.contentPending],
    [ready, styles],
  );

  const scrollToPercent = useCallback((percent: number) => {
    const current = metrics.current;
    const denominator = Math.max(
      current.contentHeight - current.viewportHeight,
      0,
    );
    listRef.current?.scrollToOffset({
      offset: denominator * (Math.min(Math.max(percent, 0), 100) / 100),
      animated: false,
    });
  }, []);

  const tryRestore = useCallback(() => {
    const current = metrics.current;
    if (
      current.restored ||
      !ready ||
      !current.viewportHeight ||
      !current.contentHeight
    ) {
      return;
    }

    current.restored = true;
    scrollToPercent(restorePercent.current);
  }, [ready, scrollToPercent]);

  /** Capture the old logical position before scaled styles are painted. */
  useLayoutEffect(() => {
    if (previousContentVersion.current === contentVersion) {
      return;
    }

    const current = metrics.current;
    const denominator = Math.max(
      current.contentHeight - current.viewportHeight,
      1,
    );
    pendingScalePercent.current = Math.min(
      Math.max((current.offset / denominator) * 100, 0),
      100,
    );
    previousContentVersion.current = contentVersion;
  }, [contentVersion]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      metrics.current.viewportHeight = event.nativeEvent.layout.height;
      tryRestore();
    },
    [tryRestore],
  );

  const handleContentSizeChange = useCallback(
    (_width: number, height: number) => {
      metrics.current.contentHeight = height;

      if (pendingScalePercent.current !== null) {
        const percent = pendingScalePercent.current;
        pendingScalePercent.current = null;
        scrollToPercent(percent);
        return;
      }

      tryRestore();
    },
    [scrollToPercent, tryRestore],
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      metrics.current.offset = contentOffset.y;
      metrics.current.contentHeight = contentSize.height;
      metrics.current.viewportHeight = layoutMeasurement.height;

      const denominator = Math.max(
        contentSize.height - layoutMeasurement.height,
        1,
      );
      const ratio = Math.min(Math.max(contentOffset.y / denominator, 0), 1);
      onPositionChange(1, Math.round(ratio * 1000) / 10);
    },
    [onPositionChange],
  );

  const signalScrollStart = useCallback(() => {
    touch.current.scrolled = true;
    onScrollStart?.();
  }, [onScrollStart]);

  const handleTouchStart = useCallback((event: GestureResponderEvent) => {
    const { pageX, pageY, touches } = event.nativeEvent;
    touch.current = {
      x: pageX,
      y: pageY,
      startedAt: Date.now(),
      scrolled: false,
      valid: touches.length === 1,
    };
  }, []);

  const handleTouchEnd = useCallback(
    (event: GestureResponderEvent) => {
      if (!onTap || !touch.current.valid || touch.current.scrolled) {
        return;
      }

      const { pageX, pageY } = event.nativeEvent;
      const distance = Math.hypot(
        pageX - touch.current.x,
        pageY - touch.current.y,
      );
      const duration = Date.now() - touch.current.startedAt;

      if (distance <= TAP_MAX_DISTANCE && duration <= TAP_MAX_DURATION_MS) {
        onTap();
      }
    },
    [onTap],
  );

  return (
    <View style={styles.rendererWrap} onLayout={handleLayout}>
      <FlatList
        ref={listRef}
        style={styles.contentScroll}
        contentContainerStyle={contentContainerStyle}
        data={ready ? data : []}
        renderItem={renderItem}
        keyExtractor={keyExtractor ?? indexKeyExtractor}
        ListEmptyComponent={ready ? null : statusContent}
        ListHeaderComponent={ready ? headerContent : null}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={16}
        windowSize={7}
        removeClippedSubviews={Platform.OS === "android"}
        onScroll={handleScroll}
        onContentSizeChange={handleContentSizeChange}
        scrollEventThrottle={64}
        onScrollBeginDrag={signalScrollStart}
        onMomentumScrollBegin={signalScrollStart}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      />
    </View>
  );
}
