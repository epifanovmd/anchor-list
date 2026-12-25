import type { FC } from "react";
import { memo } from "react";
import { StyleSheet } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { Txt, useTheme } from "../ui";

interface IUnreadBadgeProps {
  count: number;
  bottomInset: SharedValue<number>;
}

/** Счётчик новых сообщений над кнопкой возврата к концу. */
export const UnreadBadge: FC<IUnreadBadgeProps> = memo(
  ({ count, bottomInset }) => {
    const { palette } = useTheme();
    const style = useAnimatedStyle(() => ({
      transform: [{ translateY: -(bottomInset.value + 44) }],
    }));

    return (
      <Animated.View
        pointerEvents={"none"}
        style={[
          ss.badge,
          style,
          { backgroundColor: palette.accent, opacity: count > 0 ? 1 : 0 },
        ]}
      >
        <Txt role={"caption"} style={{ color: palette.accentText }}>
          {count > 99 ? "99+" : String(count)}
        </Txt>
      </Animated.View>
    );
  },
);

UnreadBadge.displayName = "UnreadBadge";

const ss = StyleSheet.create({
  badge: {
    alignItems: "center",
    borderRadius: 9,
    bottom: 0,
    minWidth: 18,
    paddingHorizontal: 5,
    position: "absolute",
    right: 23,
  },
});
