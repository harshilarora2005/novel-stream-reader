import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#F7F5F1",
    foreground: "#201C19",
    card: "#FEFCF9",
    cardForeground: "#201C19",
    primary: "#943D2B",
    primaryForeground: "#FFFDFA",
    secondary: "#E9E3DB",
    secondaryForeground: "#2F2822",
    muted: "#EEEAE4",
    mutedForeground: "#695D54",
    destructive: "#A9322A",
    destructiveForeground: "#ffffff",
    border: "#E5DED4",
    input: "#F0EBE4",
    googleButtonBg: "#FFFFFF",
    googleButtonBorder: "#747775",
    googleButtonText: "#1F1F1F",
  },
  dark: {
    background: "#1A1816",
    foreground: "#F4EFE8",
    card: "#24211E",
    cardForeground: "#F4EFE8",
    primary: "#E69076",
    primaryForeground: "#251713",
    secondary: "#36312D",
    secondaryForeground: "#F1EBE4",
    muted: "#2D2824",
    mutedForeground: "#C2B6AB",
    destructive: "#FF7B73",
    destructiveForeground: "#301514",
    border: "#3A3531",
    input: "#35302B",
    googleButtonBg: "#131314",
    googleButtonBorder: "#8E918F",
    googleButtonText: "#E3E3E3",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
