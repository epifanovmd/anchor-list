import type { FC } from "react";
import { memo } from "react";
import { StyleSheet } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { useTheme } from "../../ui";

interface ICarouselDotProps {
  index: number;
  pageLength: number;
  scrollOffset: SharedValue<number>;
}

export const CarouselDot: FC<ICarouselDotProps> = memo(
  ({ index, pageLength, scrollOffset }) => {
    const { palette } = useTheme();
    const style = useAnimatedStyle(() => {
      const distance = Math.abs(scrollOffset.value / pageLength - index);
      const nearness = Math.max(0, 1 - distance);

      return { opacity: 0.25 + 0.75 * nearness, width: 6 + 12 * nearness };
    });

    return (
      <Animated.View
        style={[ss.dot, { backgroundColor: palette.accent }, style]}
      />
    );
  },
);

CarouselDot.displayName = "CarouselDot";

const ss = StyleSheet.create({ dot: { borderRadius: 3, height: 6 } });
