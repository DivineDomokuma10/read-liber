import { StyleSheet, type TextStyle } from "react-native";

import type { ThemePalette } from "@/theme";
import {
  fonts,
  layout,
  radius,
  space,
  tracking,
  typography,
} from "@/theme";

/**
 * Onboarding carousel styles, from DS tokens: DM Sans screen-title role for
 * slide headings (§2), Literata reading-lead for body copy, DS §9 primary
 * button for the CTA, and the §5 spacing/layout constants.
 */
export const makeOnboardingStyle = (colors: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    skipRow: {
      alignItems: "flex-start",
      flexDirection: "row",
      justifyContent: "flex-end",
      paddingHorizontal: layout.headerGutter,
      paddingTop: space[4],
    },
    skip: {
      paddingHorizontal: space[2],
      paddingVertical: space[2],
      borderRadius: radius.pill,
    },
    skipLabel: {
      color: colors.text.secondary,
      fontFamily: fonts.ui.semiBold,
      fontSize: typography.button.size,
      lineHeight: typography.button.size * 1.3,
      letterSpacing: typography.button.size * tracking.label,
    } satisfies TextStyle,
    slide: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: space[8],
    },
    title: {
      color: colors.text.primary,
      fontFamily: fonts.ui.semiBold,
      fontSize: typography.screenTitle.size,
      lineHeight:
        typography.screenTitle.size * typography.screenTitle.lineHeightFactor,
      letterSpacing: typography.screenTitle.size * tracking.title,
      textAlign: "center",
      marginBottom: space[3],
    },
    body: {
      color: colors.text.secondary,
      fontFamily: fonts.reading.regular,
      fontSize: typography.readingLead.size,
      lineHeight:
        typography.readingLead.size * typography.readingLead.lineHeightFactor,
      textAlign: "center",
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      gap: space[5],
      paddingHorizontal: space[6],
      paddingBottom: layout.safeBottomMin,
    },
    dots: {
      flexDirection: "row",
      gap: space[2],
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.divider,
    },
    dotActive: {
      width: 24,
      backgroundColor: colors.text.primary,
    },
    next: {
      flex: 1,
    },
  });
