import { useEffect } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useSharedValue, withTiming } from "react-native-reanimated";

const DURATION_MS = 250;

/** Число из React, доезжающее до нового значения на UI-потоке. */
export const useAnimatedNumber = (value: number): SharedValue<number> => {
  const animated = useSharedValue(value);

  useEffect(() => {
    animated.value = withTiming(value, { duration: DURATION_MS });
  }, [value, animated]);

  return animated;
};
