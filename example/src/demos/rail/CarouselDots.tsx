import type { FC } from "react";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";

import { CarouselDot } from "./CarouselDot";

interface ICarouselDotsProps {
  count: number;
  pageLength: number;
  scrollOffset: SharedValue<number>;
}

/** Указатель страницы: едет вместе с пальцем, без рендеров. */
export const CarouselDots: FC<ICarouselDotsProps> = memo(
  ({ count, pageLength, scrollOffset }) => (
    <View style={ss.row}>
      {Array.from({ length: count }, (_, index) => (
        <CarouselDot
          key={index}
          index={index}
          pageLength={pageLength}
          scrollOffset={scrollOffset}
        />
      ))}
    </View>
  ),
);

CarouselDots.displayName = "CarouselDots";

const ss = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    paddingVertical: 10,
  },
});
