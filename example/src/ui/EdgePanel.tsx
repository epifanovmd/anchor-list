import type { FC } from "react";
import { memo } from "react";
import { StyleSheet } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { useTheme } from "./theme";
import { Txt } from "./Txt";

interface IEdgePanelProps {
  edge: "top" | "bottom";
  title: string;
  /** Сколько кромки занимает панель; ноль — её нет. */
  height: SharedValue<number>;
}

/** Полупрозрачная панель поверх списка: навбар сверху или поле ввода снизу. */
export const EdgePanel: FC<IEdgePanelProps> = memo(
  ({ edge, title, height }) => {
    const { palette } = useTheme();
    const style = useAnimatedStyle(() => ({
      height: height.value,
      opacity: height.value > 1 ? 0.92 : 0,
    }));

    return (
      <Animated.View
        pointerEvents={"none"}
        style={[
          ss.panel,
          edge === "top" ? ss.top : ss.bottom,
          { backgroundColor: palette.surface, borderColor: palette.border },
          style,
        ]}
      >
        <Txt role={"caption"} muted numberOfLines={1}>
          {title}
        </Txt>
      </Animated.View>
    );
  },
);

EdgePanel.displayName = "EdgePanel";

const ss = StyleSheet.create({
  bottom: { borderTopWidth: StyleSheet.hairlineWidth, bottom: 0 },
  panel: {
    alignItems: "center",
    justifyContent: "center",
    left: 0,
    overflow: "hidden",
    position: "absolute",
    right: 0,
  },
  top: { borderBottomWidth: StyleSheet.hairlineWidth, top: 0 },
});
