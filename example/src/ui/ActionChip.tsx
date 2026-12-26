import type { FC } from "react";
import { memo } from "react";
import { Pressable, StyleSheet } from "react-native";

import type { IPalette } from "./theme";
import { useTheme } from "./theme";
import { Txt } from "./Txt";

/** Смысл кнопки: обычное действие, главное на экране или удаление. */
export type ChipTone = "neutral" | "accent" | "danger";

interface IActionChipProps {
  title: string;
  onPress: () => void;
  tone?: ChipTone;
  disabled?: boolean;
}

const colorsOf = (palette: IPalette, tone: ChipTone) =>
  ({
    accent: { background: palette.accent, text: palette.accentText },
    danger: { background: palette.dangerSoft, text: palette.danger },
    neutral: { background: palette.pill, text: palette.text },
  })[tone];

/** Кнопка разового действия. */
export const ActionChip: FC<IActionChipProps> = memo(
  ({ title, onPress, tone = "neutral", disabled = false }) => {
    const { palette } = useTheme();
    const { background, text } = colorsOf(palette, tone);

    return (
      <Pressable
        accessibilityRole={"button"}
        disabled={disabled}
        hitSlop={4}
        onPress={onPress}
        style={({ pressed }) => [
          ss.chip,
          { backgroundColor: background },
          pressed && ss.pressed,
          disabled && ss.disabled,
        ]}
      >
        <Txt role={"label"} numberOfLines={1} style={{ color: text }}>
          {title}
        </Txt>
      </Pressable>
    );
  },
);

ActionChip.displayName = "ActionChip";

const ss = StyleSheet.create({
  chip: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
