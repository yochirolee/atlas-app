import { useTheme } from "./useTheme";

/**
 * Theme-aware chrome for camera / scanner screens.
 * Viewfinder mask stays dark for contrast; bars, sheets, and panels follow app theme.
 */
export function useScannerChrome(): {
  isDarkMode: boolean;
  blurTint: "dark" | "light";
  statusBarStyle: "light-content" | "dark-content";
  chromeFg: string;
  chromeMuted: string;
  iconBtnBg: string;
  panelBg: string;
  panelBorder: string;
  containerBg: string;
} {
  const { Colors, isDarkMode } = useTheme();
  return {
    isDarkMode,
    blurTint: isDarkMode ? "dark" : "light",
    statusBarStyle: isDarkMode ? "light-content" : "dark-content",
    chromeFg: Colors.textPrimary,
    chromeMuted: Colors.textMuted,
    iconBtnBg: isDarkMode ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.06)",
    panelBg: isDarkMode ? "rgba(255,255,255,0.08)" : Colors.elevated,
    panelBorder: isDarkMode ? "rgba(255,255,255,0.12)" : Colors.cardBorder,
    containerBg: Colors.bg,
  };
}
