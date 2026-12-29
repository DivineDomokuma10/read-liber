import { useCallback, useMemo, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  ActivityIndicator,
  SectionList,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { makeLibraryStyle } from "@/styles";
import { useStyles, useTheme } from "@/theme/useTheme";
import type { Document } from "@/types/document";
import {
  filterDocumentsByName,
  isFileAccessible,
  normalizeLibraryQuery,
  toDocument,
} from "@/utils";
import { Database } from "@/services/db.services";

import { EmptyLibrary } from "@/components/EmptyLibrary";
import { AmbientBackground } from "@/components/AmbientBackground";
import { DocumentListItem } from "@/components/DocumentListItem";
import { FilterPill } from "@/components/FilterPill";
import { IconButton } from "@/components/IconButton";
import {
  MoonIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  XCircleIcon,
} from "@/components/icons";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useDocFilePicker } from "@/hooks";
import { layout } from "@/theme";

type LibraryState =
  | { status: "loading"; documents: Document[] }
  | { status: "ready"; documents: Document[] }
  | { status: "error"; documents: Document[]; message: string };

type LibrarySection = {
  key: "favorites" | "recent";
  title: "Favorites" | "Recent";
  data: Document[];
};

type LibraryFilter = "all" | "favorites";

/**
 * Home / Library — spec:7, spec:8, spec:11.
 * Not a file manager: recent docs + search + open action only.
 * Reads from expo-sqlite; empty DB renders <EmptyLibrary /> (spec:8).
 */
export default function Library() {
  const insets = useSafeAreaInsets();
  const { onFilePick } = useDocFilePicker();
  const styles = useStyles(makeLibraryStyle);
  const { colors, isDark, toggleTheme } = useTheme();

  const [query, setQuery] = useState("");
  const [searchActive, setSearchActive] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const [state, setState] = useState<LibraryState>({
    status: "loading",
    documents: [],
  });

  const [favoritePendingIds, setFavoritePendingIds] = useState<Set<string>>(
    () => new Set(),
  );

  const latestRequestRef = useRef(0);
  const favoritePendingRef = useRef<Set<string>>(new Set());
  const loadDocuments = useCallback(async (showLoading = false) => {
    const requestId = ++latestRequestRef.current;

    if (showLoading) {
      setState((current) =>
        current.documents.length > 0
          ? current
          : { status: "loading", documents: [] },
      );
    }

    try {
      const rows = await Database.getDocuments();
      const documents = rows.map((row) => ({
        ...toDocument(row),
        /**
         * Only rows without a permanent ingested copy need a live stat —
         * the cache/content URI they point to can expire. Ingested copies
         * live in app-private storage and are trusted without re-statting
         * (a missing ingested copy surfaces when the document is opened).
         */
        available: row.local_uri ? true : isFileAccessible(row.uri),
      }));

      if (requestId !== latestRequestRef.current) {
        return false;
      }

      setState({ status: "ready", documents });
      return true;
    } catch (e) {
      console.error("Library load failed:", e);

      if (requestId !== latestRequestRef.current) {
        return false;
      }

      setState((current) => ({
        status: "error",
        documents: current.documents,
        message: "Your library couldn’t be loaded. Please try again.",
      }));
      return false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDocuments(true);

      return () => {
        // Invalidate work started by the screen that just lost focus. A later
        // focus/mutation owns a larger request id and cannot be overwritten.
        latestRequestRef.current += 1;
      };
    }, [loadDocuments]),
  );

  const handleOpenDocument = async () => {
    const saved = await onFilePick();

    if (saved) {
      await loadDocuments();
      router.push({ pathname: "/reader", params: { id: saved.id } });
    }
  };

  const handlePressDocument = (doc: Document) => {
    router.push({ pathname: "/reader", params: { id: doc.id } });
  };

  const handleFavoriteChange = useCallback(
    async (document: Document, favorite: boolean) => {
      if (favoritePendingRef.current.has(document.id)) {
        return;
      }

      favoritePendingRef.current.add(document.id);
      // A mutation owns the newest state; invalidate any older focus refresh
      // whose result could otherwise overwrite this favorite value.
      latestRequestRef.current += 1;
      setFavoriteError(null);
      setFavoritePendingIds((current) => {
        const next = new Set(current);
        next.add(document.id);
        return next;
      });

      try {
        const result = await Database.setFavorite(
          document.id,
          favorite ? 1 : 0,
        );
        if (result.changes !== 1) {
          throw new Error(`Document ${document.id} was not updated.`);
        }

        setState((current) => ({
          ...current,
          documents: current.documents.map((item) =>
            item.id === document.id ? { ...item, favorite } : item,
          ),
        }));
      } catch (error) {
        console.error("Favorite update failed:", error);
        setFavoriteError("Favorite couldn’t be updated. Please try again.");
      } finally {
        favoritePendingRef.current.delete(document.id);
        setFavoritePendingIds((current) => {
          const next = new Set(current);
          next.delete(document.id);
          return next;
        });
      }
    },
    [],
  );

  const documents = state.documents;
  const hasDocuments = documents.length > 0;
  const normalizedQuery = normalizeLibraryQuery(query);
  const hasSearchQuery = normalizedQuery.length > 0;
  const visibleDocuments = useMemo(() => {
    const filtered =
      filter === "favorites"
        ? documents.filter((document) => document.favorite)
        : documents;
    return filterDocumentsByName(filtered, query);
  }, [documents, filter, query]);
  const hasVisibleDocuments = visibleDocuments.length > 0;
  const sections = useMemo<LibrarySection[]>(() => {
    const favorites = visibleDocuments.filter((document) => document.favorite);
    const recent = visibleDocuments.filter((document) => !document.favorite);
    const next: LibrarySection[] = [];

    if (filter === "favorites") {
      return favorites.length > 0
        ? [{ key: "favorites", title: "Favorites", data: favorites }]
        : [];
    }

    if (favorites.length > 0) {
      next.push({ key: "favorites", title: "Favorites", data: favorites });
    }
    if (recent.length > 0) {
      next.push({ key: "recent", title: "Recent", data: recent });
    }

    return next;
  }, [filter, visibleDocuments]);

  const closeSearch = () => {
    setQuery("");
    setSearchActive(false);
  };

  return (
    <AmbientBackground>
      <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
        <View style={[styles.header, searchActive && styles.searchHeader]}>
          {searchActive ? (
            <>
              <View style={styles.searchField}>
                <View style={styles.searchFieldSurface}>
                  <View pointerEvents="none" style={styles.searchIcon}>
                    <SearchIcon size={18} color={colors.text.muted} />
                  </View>
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                    autoCapitalize="none"
                    autoComplete="off"
                    autoCorrect={false}
                    inputMode="search"
                    returnKeyType="search"
                    maxLength={120}
                    placeholder="Search documents"
                    placeholderTextColor={colors.text.muted}
                    selectionColor={colors.brand.secondary}
                    underlineColorAndroid="transparent"
                    style={styles.searchInput}
                    accessibilityRole="search"
                    accessibilityLabel="Search documents by filename"
                  />
                  {query.length > 0 ? (
                    <TouchableOpacity
                      style={styles.searchClear}
                      onPress={() => setQuery("")}
                      accessibilityRole="button"
                      accessibilityLabel="Clear library search"
                    >
                      <XCircleIcon size={18} color={colors.text.secondary} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              <TouchableOpacity
                style={styles.searchCancel}
                onPress={closeSearch}
                accessibilityRole="button"
                accessibilityLabel="Cancel library search"
              >
                <Text style={styles.searchCancelLabel}>Cancel</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.headerTitleBlock}>
                <Text style={styles.headerEyebrow}>Your reader</Text>
                <Text style={styles.headerTitle}>Recent</Text>
              </View>

              <View style={styles.headerActions}>
                <IconButton
                  accessibilityLabel={
                    isDark ? "Switch to light theme" : "Switch to dark theme"
                  }
                  accessibilityRole="togglebutton"
                  accessibilityState={{ checked: isDark }}
                  onPress={toggleTheme}
                >
                  <MoonIcon color={colors.text.primary} />
                </IconButton>
                <IconButton
                  accessibilityLabel="Search library"
                  onPress={() => setSearchActive(true)}
                >
                  <SearchIcon color={colors.text.primary} />
                </IconButton>
              </View>
            </>
          )}
        </View>

        <View style={styles.filters}>
          <FilterPill
            active={filter === "all"}
            label="All"
            onPress={() => setFilter("all")}
          />
          <FilterPill
            active={filter === "favorites"}
            label="Favorites"
            icon={(color) => <StarIcon size={13} color={color} />}
            onPress={() => setFilter("favorites")}
          />
        </View>

        {hasDocuments ? (
          <>
            {favoriteError ? (
              <View style={styles.errorBanner} accessibilityLiveRegion="polite">
                <Text style={styles.errorBannerText}>{favoriteError}</Text>
                <TouchableOpacity
                  onPress={() => setFavoriteError(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss favorite error"
                >
                  <Text style={styles.errorBannerAction}>Dismiss</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {state.status === "error" ? (
              <View style={styles.errorBanner} accessibilityLiveRegion="polite">
                <Text style={styles.errorBannerText}>{state.message}</Text>
                <TouchableOpacity
                  onPress={() => void loadDocuments()}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading library"
                >
                  <Text style={styles.errorBannerAction}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {(hasSearchQuery || filter === "favorites") &&
            !hasVisibleDocuments ? (
              <View style={styles.stateContainer}>
                <Text style={styles.stateTitle}>
                  {hasSearchQuery ? "No documents found" : "No favorites yet"}
                </Text>
                <Text style={styles.stateMessage}>
                  {hasSearchQuery
                    ? "Try a different filename or open a new document."
                    : "Star a document to keep it close at hand."}
                </Text>
                {hasSearchQuery ? (
                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() => setQuery("")}
                    accessibilityRole="button"
                    accessibilityLabel="Clear library search"
                  >
                    <Text style={styles.retryButtonLabel}>Clear search</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() => setFilter("all")}
                    accessibilityRole="button"
                    accessibilityLabel="Show all documents"
                  >
                    <Text style={styles.retryButtonLabel}>Show all</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.secondaryStateButton}
                  onPress={handleOpenDocument}
                  accessibilityRole="button"
                  accessibilityLabel="Open a document"
                >
                  <Text style={styles.secondaryStateButtonLabel}>
                    Open a document
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.listWrap}>
                <SectionList
                  sections={sections}
                  extraData={favoritePendingIds}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={styles.listContent}
                  keyboardDismissMode="on-drag"
                  keyboardShouldPersistTaps="handled"
                  stickySectionHeadersEnabled={false}
                  renderItem={({ item }) => (
                    <DocumentListItem
                      document={item}
                      onPress={handlePressDocument}
                      onFavoriteChange={(document, favorite) =>
                        void handleFavoriteChange(document, favorite)
                      }
                      favoritePending={favoritePendingIds.has(item.id)}
                    />
                  )}
                />
              </View>
            )}
          </>
        ) : state.status === "loading" ? (
          <View style={styles.stateContainer}>
            <ActivityIndicator
              accessibilityLabel="Loading library"
              accessibilityRole="progressbar"
            />
            <Text style={styles.stateMessage}>Loading your library…</Text>
          </View>
        ) : state.status === "error" ? (
          <View style={styles.stateContainer}>
            <Text style={styles.stateTitle}>Couldn’t load library</Text>
            <Text style={styles.stateMessage}>{state.message}</Text>
            <PrimaryButton
              label="Retry"
              style={styles.primaryStateButton}
              onPress={() => void loadDocuments(true)}
              accessibilityRole="button"
              accessibilityLabel="Retry loading library"
            />
          </View>
        ) : (
          <EmptyLibrary />
        )}

        {state.status !== "loading" ? (
          <PrimaryButton
            label="Open document"
            icon={<PlusIcon size={16} color={colors.brand.onPrimary} />}
            style={[
              styles.fab,
              { bottom: Math.max(insets.bottom, layout.safeBottomMin) },
            ]}
            onPress={handleOpenDocument}
            accessibilityLabel="Open a document"
          />
        ) : null}
      </SafeAreaView>
    </AmbientBackground>
  );
}
