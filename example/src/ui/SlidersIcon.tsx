import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

interface ISlidersIconProps {
  color: string;
}

/** Где стоит бегунок на каждой из трёх линий, доля ширины. */
const KNOBS = ["62%", "18%", "48%"] as const;

/** Значок настроек. Фигурами: символ шрифта на платформах разный. */
export const SlidersIcon: FC<ISlidersIconProps> = memo(({ color }) => (
  <View style={ss.icon}>
    {KNOBS.map(left => (
      <View key={left} style={[ss.line, { backgroundColor: color }]}>
        <View style={[ss.knob, { backgroundColor: color, left }]} />
      </View>
    ))}
  </View>
));

SlidersIcon.displayName = "SlidersIcon";

const ss = StyleSheet.create({
  icon: { gap: 4, width: 16 },
  knob: {
    borderRadius: 2.5,
    height: 5,
    position: "absolute",
    top: -1.75,
    width: 5,
  },
  line: { borderRadius: 1, height: 1.5 },
});
