import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { useTheme } from "../ui/theme";
import { Txt } from "../ui/Txt";
import type { IPerfFigure } from "./perf-figures";

/** Число главной строки: подпись и величина под ней. */
export const PerfCell: FC<IPerfFigure> = memo(({ label, value, tone }) => {
  const { palette } = useTheme();
  const color = {
    danger: palette.danger,
    neutral: palette.text,
    success: palette.success,
    warning: palette.warning,
  }[tone];

  return (
    <View style={ss.cell}>
      <Txt role={"caption"} muted numberOfLines={1} style={ss.label}>
        {label}
      </Txt>
      <Txt role={"label"} numberOfLines={1} style={[ss.value, { color }]}>
        {value}
      </Txt>
    </View>
  );
});

PerfCell.displayName = "PerfCell";

const ss = StyleSheet.create({
  cell: { alignItems: "center", flex: 1 },
  label: { fontSize: 10, lineHeight: 13 },
  value: { fontVariant: ["tabular-nums"] },
});
