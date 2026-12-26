import { useColorScheme } from "react-native";

/** Палитра стендов: ровно те цвета, что нужны примерам, и ни одного лишнего. */
export interface IPalette {
  background: string;
  surface: string;
  /** Подложка плашек и полей. */
  panel: string;
  bubble: string;
  /** Своё сообщение в чате. */
  own: string;
  pill: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  /** Подложка выбранного: акцент, приглушённый до фона. */
  accentSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
}

const LIGHT: IPalette = {
  background: "#FFFFFF",
  surface: "#F7F9FC",
  panel: "#F0F3F7",
  bubble: "#EEF1F5",
  own: "#DCEBFF",
  pill: "#E3E8EF",
  border: "#DDE3EB",
  text: "#12181F",
  textMuted: "#65717F",
  accent: "#2F6FED",
  accentText: "#FFFFFF",
  accentSoft: "#E3ECFE",
  success: "#12805C",
  successSoft: "#DDF4EA",
  warning: "#A15C07",
  warningSoft: "#FDF0D9",
  danger: "#C93636",
  dangerSoft: "#FCE6E6",
};

const DARK: IPalette = {
  background: "#0F1318",
  surface: "#171C23",
  panel: "#1F252D",
  bubble: "#262C35",
  own: "#234A78",
  pill: "#303843",
  border: "#2C343E",
  text: "#EDF1F6",
  textMuted: "#93A1B1",
  accent: "#6AA3FF",
  accentText: "#0B1017",
  accentSoft: "#1E3354",
  success: "#5CD3A5",
  successSoft: "#17372C",
  warning: "#F0B45B",
  warningSoft: "#3D2E16",
  danger: "#FF8585",
  dangerSoft: "#432022",
};

/** Тема стенда; следует системной. */
export const useTheme = (): { palette: IPalette; isDark: boolean } => {
  const isDark = useColorScheme() === "dark";

  return { palette: isDark ? DARK : LIGHT, isDark };
};
