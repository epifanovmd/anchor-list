import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import type { IPalette } from "./theme";
import { useTheme } from "./theme";
import { Txt } from "./Txt";

/** Оценка величины: без оценки, как задумано, под вопросом, плохо. */
export type StatTone = "neutral" | "success" | "warning" | "danger";

interface IStatProps {
  label: string;
  value: string;
  tone?: StatTone;
}

const colorsOf = (palette: IPalette, tone: StatTone) =>
  ({
    danger: { background: palette.dangerSoft, text: palette.danger },
    neutral: { background: palette.panel, text: palette.text },
    success: { background: palette.successSoft, text: palette.success },
    warning: { background: palette.warningSoft, text: palette.warning },
  })[tone];

/** Величина, за которой на стенде наблюдают. */
export const Stat: FC<IStatProps> = memo(
  ({ label, value, tone = "neutral" }) => {
    const { palette } = useTheme();
    const { background, text } = colorsOf(palette, tone);

    return (
      <View style={[ss.card, { backgroundColor: background }]}>
        <Txt role={"caption"} muted numberOfLines={1}>
          {label}
        </Txt>
        <Txt
          role={"label"}
          numberOfLines={1}
          style={[ss.value, { color: text }]}
        >
          {value}
        </Txt>
      </View>
    );
  },
);

Stat.displayName = "Stat";

const ss = StyleSheet.create({
  card: {
    borderRadius: 10,
    flexGrow: 1,
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  value: { fontVariant: ["tabular-nums"] },
});
