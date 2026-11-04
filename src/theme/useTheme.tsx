import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useColorScheme } from "react-native";
import Storage from "expo-sqlite/kv-store";

import { darkPalette } from "./colors.dark";
import { lightPalette } from "./colors.light";
import type { ThemePalette } from "./palette.types";

export type Theme = {
  isDark: boolean;
  colors: ThemePalette;
  toggleTheme: () => void;
};

type ThemeMode = "light" | "dark";

const THEME_KEY = "themePreference";
const ThemeContext = createContext<Theme | null>(null);

function readThemePreference(): ThemeMode | null {
  try {
    const stored = Storage.getItemSync(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>(
    () => readThemePreference() ?? (systemScheme === "dark" ? "dark" : "light"),
  );

  const toggleTheme = useCallback(() => {
    setMode((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        Storage.setItemSync(THEME_KEY, next);
      } catch {
        // Keep the in-memory preference when persistence is unavailable.
      }
      return next;
    });
  }, []);

  const value = useMemo<Theme>(() => {
    const isDark = mode === "dark";
    return {
      isDark,
      colors: isDark ? darkPalette : lightPalette,
      toggleTheme,
    };
  }, [mode, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Resolves the persisted app preference, initially seeded from the system. */
export function useTheme(): Theme {
  const theme = useContext(ThemeContext);

  if (!theme) {
    throw new Error("useTheme must be used within ThemeProvider");
  }

  return theme;
}

/**
 * Builds a style sheet through a theme factory, memoized per palette so
 * light/dark switches are the only rebuild trigger. Factories should be
 * module-level exports (stable identity), not inline lambdas.
 */
export function useStyles<T>(makeStyles: (colors: ThemePalette) => T): T {
  const { colors } = useTheme();
  return useMemo(() => makeStyles(colors), [colors, makeStyles]);
}
